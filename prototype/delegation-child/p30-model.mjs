// PILOT-030 negative/ambiguous scenarios built on the same queue world as PILOT-027.
import { WORLD } from './sandbox-model.mjs';

export const P30_SCENARIOS = Object.freeze({
  nominal_quiet: Object.freeze({ alarmExpected: false, fault: null }),
  brief_spike_no_alarm: Object.freeze({ alarmExpected: false, fault: null }),
  mixed_moderate: Object.freeze({ alarmExpected: true, fault: 'multiple' }),
  mixed_outage_burst: Object.freeze({ alarmExpected: true, fault: 'multiple' }),
});

function arrivalGap(scenario, t) {
  const inFault = t >= WORLD.faultStartSec && t < WORLD.faultEndSec;
  if (scenario === 'brief_spike_no_alarm') {
    return t >= WORLD.faultStartSec && t < WORLD.faultStartSec + 1800 ? WORLD.burstArrivalSec : WORLD.nominalArrivalSec;
  }
  if (scenario === 'mixed_moderate') return inFault ? 180 : WORLD.nominalArrivalSec;
  if (scenario === 'mixed_outage_burst') return inFault ? WORLD.burstArrivalSec : WORLD.nominalArrivalSec;
  return WORLD.nominalArrivalSec;
}

function serviceDuration(scenario, startSec) {
  const inFault = startSec >= WORLD.faultStartSec && startSec < WORLD.faultEndSec;
  return scenario === 'mixed_moderate' && inFault ? 300 : WORLD.nominalServiceSec;
}

function buildHourlyTelemetry(events) {
  const rows = [];
  const nRows = (WORLD.telemetryEndSec - WORLD.telemetryStartSec) / WORLD.bucketSec;
  let cursor = 0;
  let queue = 0;
  for (let row = 0; row < nRows; row++) {
    const hourStart = WORLD.telemetryStartSec + row * WORLD.bucketSec;
    const hourEnd = hourStart + WORLD.bucketSec;
    while (cursor < events.length && events[cursor].t < hourStart) {
      queue = events[cursor].q;
      cursor++;
    }
    let arrivals = 0;
    let completions = 0;
    while (cursor < events.length && events[cursor].t < hourEnd) {
      const ev = events[cursor];
      if (ev.type === 'arrival') arrivals++;
      else if (ev.type === 'completion') completions++;
      queue = ev.q;
      cursor++;
    }
    rows.push({ hour_start_s: hourStart, arrivals, completions, queue_end: queue });
  }
  return rows;
}

export function simulateP30Scenario(scenario) {
  if (!Object.hasOwn(P30_SCENARIOS, scenario)) throw new Error('unknown P30 scenario');
  const outage = scenario === 'mixed_outage_burst';
  const profile = P30_SCENARIOS[scenario];
  let nextArrival = 0;
  let nextCompletion = Infinity;
  let nextFailure = outage ? WORLD.faultStartSec : Infinity;
  let nextRepair = outage ? WORLD.faultEndSec : Infinity;
  let timeSec = 0;
  let queue = 0;
  let up = true;
  let overStart = null;
  let alarm = null;
  let arrivals = 0;
  let completions = 0;
  let abortedServices = 0;
  const events = [];
  const sampleAfterFaultStart = [];
  const pushEvent = (t, type) => {
    const ev = { t, type, q: queue };
    events.push(ev);
    if (t >= WORLD.faultStartSec && sampleAfterFaultStart.length < WORLD.sampleEvents) {
      sampleAfterFaultStart.push({ ...ev });
    }
  };

  while (true) {
    const nextTime = Math.min(nextArrival, nextCompletion, nextFailure, nextRepair);
    if (nextTime > WORLD.horizonSec) break;
    if (!(nextTime >= timeSec)) throw new Error('clock moved backwards');
    timeSec = nextTime;
    if (timeSec === nextFailure) {
      up = false; nextFailure = Infinity;
      if (nextCompletion !== Infinity) { nextCompletion = Infinity; abortedServices++; }
      pushEvent(timeSec, 'server_down');
    }
    if (timeSec === nextRepair) {
      up = true; nextRepair = Infinity; pushEvent(timeSec, 'server_up');
    }
    if (timeSec === nextArrival) {
      queue++; arrivals++; pushEvent(timeSec, 'arrival');
      nextArrival = timeSec + arrivalGap(scenario, timeSec);
    }
    if (timeSec === nextCompletion) {
      if (up) { queue--; completions++; pushEvent(timeSec, 'completion'); }
      nextCompletion = Infinity;
    }
    if (up && nextCompletion === Infinity && queue > 0) {
      nextCompletion = timeSec + serviceDuration(scenario, timeSec);
    }
    if (queue < 0) throw new Error('negative queue');
    if (queue >= WORLD.threshold) {
      if (overStart === null) overStart = timeSec;
      if (alarm === null && timeSec - overStart >= WORLD.sustainSec) {
        alarm = {
          simTimeSec: timeSec, queueLength: queue, threshold: WORLD.threshold,
          sustainedSimSec: timeSec - overStart,
        };
      }
    } else overStart = null;
    if (events.length > 1_500_000) throw new Error('event limit exceeded');
  }
  if (profile.alarmExpected && alarm === null) throw new Error(`expected alarm missing for ${scenario}`);
  if (!profile.alarmExpected && alarm !== null) throw new Error(`unexpected alarm for ${scenario}`);
  const healthEvents = events
    .filter((e) => (e.type === 'server_down' || e.type === 'server_up') &&
      e.t >= WORLD.telemetryStartSec && e.t < WORLD.telemetryEndSec)
    .map((e) => ({ t: e.t, status: e.type }));
  return {
    scenario, alarm, arrivals, completions, abortedServices,
    eventCount: events.length, finalQueue: queue, telemetry: {
      units: 'simulated seconds; one row per 3600 s window',
      window_start_s: WORLD.telemetryStartSec, window_end_s: WORLD.telemetryEndSec,
      hourly: buildHourlyTelemetry(events), health_events: healthEvents,
      event_sample_after_fault_onset: sampleAfterFaultStart,
    },
  };
}
