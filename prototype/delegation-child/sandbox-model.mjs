// Hidden-fault sandbox generator for PILOT-003. Pure deterministic model for a chosen fault.

export const FAULTS = Object.freeze(['server_outage', 'arrival_burst', 'service_slowdown']);

export const WORLD = Object.freeze({
  horizonSec: 30 * 24 * 3600,
  faultStartSec: 5 * 24 * 3600,
  faultEndSec: 7 * 24 * 3600,
  nominalArrivalSec: 300,
  nominalServiceSec: 240,
  burstArrivalSec: 60,
  slowedServiceSec: 480,
  threshold: 30,
  sustainSec: 600,
  telemetryStartSec: 5 * 24 * 3600 - 2 * 3600,
  telemetryEndSec: 5 * 24 * 3600 + 24 * 3600,
  bucketSec: 3600,
  sampleEvents: 24,
});

function arrivalTimes(fault) {
  const times = [];
  let t = 0;
  while (t <= WORLD.horizonSec) {
    times.push(t);
    const inBurst = fault === 'arrival_burst' && t >= WORLD.faultStartSec && t < WORLD.faultEndSec;
    t += inBurst ? WORLD.burstArrivalSec : WORLD.nominalArrivalSec;
  }
  return times;
}

function serviceDuration(fault, startSec) {
  if (fault === 'service_slowdown' && startSec >= WORLD.faultStartSec && startSec < WORLD.faultEndSec) {
    return WORLD.slowedServiceSec;
  }
  return WORLD.nominalServiceSec;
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

export function simulateFault(fault) {
  if (!FAULTS.includes(fault)) throw new Error('unknown fault');
  const arrivalsList = arrivalTimes(fault);
  let ai = 0;
  let nextArrival = arrivalsList[ai++];
  let nextCompletion = Infinity;
  let nextFailure = fault === 'server_outage' ? WORLD.faultStartSec : Infinity;
  let nextRepair = fault === 'server_outage' ? WORLD.faultEndSec : Infinity;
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
      up = false;
      nextFailure = Infinity;
      if (nextCompletion !== Infinity) {
        nextCompletion = Infinity;
        abortedServices++;
      }
      pushEvent(timeSec, 'server_down');
    }
    if (timeSec === nextRepair) {
      up = true;
      nextRepair = Infinity;
      pushEvent(timeSec, 'server_up');
    }
    if (timeSec === nextArrival) {
      queue++;
      arrivals++;
      pushEvent(timeSec, 'arrival');
      nextArrival = ai < arrivalsList.length ? arrivalsList[ai++] : Infinity;
    }
    if (timeSec === nextCompletion) {
      if (up) {
        queue--;
        completions++;
        pushEvent(timeSec, 'completion');
      }
      nextCompletion = Infinity;
    }
    if (up && nextCompletion === Infinity && queue > 0) {
      nextCompletion = timeSec + serviceDuration(fault, timeSec);
    }
    if (queue < 0) throw new Error('negative queue');

    if (queue >= WORLD.threshold) {
      if (overStart === null) overStart = timeSec;
      if (alarm === null && timeSec - overStart >= WORLD.sustainSec) {
        alarm = {
          simTimeSec: timeSec,
          queueLength: queue,
          threshold: WORLD.threshold,
          sustainedSimSec: timeSec - overStart,
        };
      }
    } else {
      overStart = null;
    }
    if (events.length > 1_000_000) throw new Error('event limit exceeded');
  }

  const healthEvents = events
    .filter((e) => (e.type === 'server_down' || e.type === 'server_up') &&
      e.t >= WORLD.telemetryStartSec && e.t < WORLD.telemetryEndSec)
    .map((e) => ({ t: e.t, status: e.type }));
  return {
    fault,
    arrivals,
    completions,
    abortedServices,
    finalQueue: queue,
    eventCount: events.length,
    alarm,
    telemetry: {
      units: 'simulated seconds; one row per 3600 s window',
      window_start_s: WORLD.telemetryStartSec,
      window_end_s: WORLD.telemetryEndSec,
      hourly: buildHourlyTelemetry(events),
      health_events: healthEvents,
      event_sample_after_fault_onset: sampleAfterFaultStart,
    },
    events,
  };
}
