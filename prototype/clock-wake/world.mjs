// PILOT-001 deterministic single-server world. Pure local computation, no I/O or model/network calls.

export const DEFAULTS = Object.freeze({
  horizonSec: 30 * 24 * 3600,
  arrivalIntervalSec: 300,
  serviceTimeSec: 240,
  threshold: 30,
  sustainSec: 600,
  failureStartSec: 5 * 24 * 3600,
  failureDurationSec: 2 * 24 * 3600,
});

export const SCENARIOS = Object.freeze({
  outage: Object.freeze({ ...DEFAULTS }),
  quiet: Object.freeze({ ...DEFAULTS, failureStartSec: null, failureDurationSec: 0 }),
  short: Object.freeze({ ...DEFAULTS, failureDurationSec: 1800 }),
});

function normalized(options) {
  return { ...DEFAULTS, ...options };
}

function sentinelUpdate(state, alarm, overStart, timeSec, opts) {
  if (state.queue >= opts.threshold) {
    if (overStart === null) overStart = timeSec;
    if (alarm === null && timeSec - overStart >= opts.sustainSec) {
      alarm = {
        simTimeSec: timeSec,
        queueLength: state.queue,
        threshold: opts.threshold,
        sustainedSimSec: timeSec - overStart,
      };
    }
  } else {
    overStart = null;
  }
  return { alarm, overStart };
}

/**
 * Event-driven clock: visit only timestamps that change the world.
 * Event order at one timestamp: failure/repair -> arrival -> completion -> schedule service.
 */
export function simulateEventDriven(overrides = {}) {
  const opts = normalized(overrides);
  const failStart = opts.failureStartSec === null ? Infinity : opts.failureStartSec;
  const failEnd = Number.isFinite(failStart) && opts.failureDurationSec > 0
    ? failStart + opts.failureDurationSec
    : Infinity;

  const state = { queue: 0, up: true };
  let timeSec = 0;
  let nextArrival = 0;
  let nextCompletion = Infinity;
  let nextFailure = failStart;
  let nextRepair = failEnd;
  let overStart = null;
  let alarm = null;
  let eventCount = 0;
  let arrivals = 0;
  let completions = 0;
  let abortedServices = 0;
  let lastEventTimeSec = null;

  while (true) {
    const nextTime = Math.min(nextArrival, nextCompletion, nextFailure, nextRepair);
    if (nextTime > opts.horizonSec) break;
    if (!(nextTime >= timeSec)) throw new Error('clock moved backwards');
    timeSec = nextTime;
    lastEventTimeSec = timeSec;
    eventCount++;
    if (eventCount > 1_000_000) throw new Error('event safety limit exceeded');

    if (timeSec === nextFailure) {
      state.up = false;
      nextFailure = Infinity;
      if (nextCompletion !== Infinity) {
        nextCompletion = Infinity;
        abortedServices++;
      }
    }
    if (timeSec === nextRepair) {
      state.up = true;
      nextRepair = Infinity;
    }
    if (timeSec === nextArrival) {
      state.queue++;
      arrivals++;
      nextArrival = timeSec + opts.arrivalIntervalSec;
    }
    if (timeSec === nextCompletion) {
      if (state.up) {
        state.queue--;
        completions++;
      }
      nextCompletion = Infinity;
    }
    if (state.up && nextCompletion === Infinity && state.queue > 0) {
      nextCompletion = timeSec + opts.serviceTimeSec;
    }
    if (state.queue < 0) throw new Error('negative queue');

    const updated = sentinelUpdate(state, alarm, overStart, timeSec, opts);
    alarm = updated.alarm;
    overStart = updated.overStart;
  }

  return {
    engine: 'event-driven',
    arrivals,
    completions,
    abortedServices,
    finalQueue: state.queue,
    eventCount,
    lastEventTimeSec,
    alarm,
  };
}

/**
 * Reference clock: visit every integer second, but update the world and sentinel only at event seconds.
 * It uses the same event ordering and rules as simulateEventDriven.
 */
export function simulateTick(overrides = {}) {
  const opts = normalized(overrides);
  const failStart = opts.failureStartSec === null ? Infinity : opts.failureStartSec;
  const failEnd = Number.isFinite(failStart) && opts.failureDurationSec > 0
    ? failStart + opts.failureDurationSec
    : Infinity;

  const state = { queue: 0, up: true };
  let nextArrival = 0;
  let nextCompletion = Infinity;
  let overStart = null;
  let alarm = null;
  let eventCount = 0;
  let arrivals = 0;
  let completions = 0;
  let abortedServices = 0;
  let lastEventTimeSec = null;

  for (let timeSec = 0; timeSec <= opts.horizonSec; timeSec++) {
    let eventHere = false;

    if (timeSec === failStart) {
      state.up = false;
      eventHere = true;
      if (nextCompletion !== Infinity) {
        nextCompletion = Infinity;
        abortedServices++;
      }
    }
    if (timeSec === failEnd) {
      state.up = true;
      eventHere = true;
    }
    if (timeSec === nextArrival) {
      state.queue++;
      arrivals++;
      nextArrival += opts.arrivalIntervalSec;
      eventHere = true;
    }
    if (timeSec === nextCompletion) {
      if (state.up) {
        state.queue--;
        completions++;
      }
      nextCompletion = Infinity;
      eventHere = true;
    }
    if (state.up && nextCompletion === Infinity && state.queue > 0) {
      nextCompletion = timeSec + opts.serviceTimeSec;
    }
    if (state.queue < 0) throw new Error('negative queue');
    if (!eventHere) continue;

    eventCount++;
    if (eventCount > 1_000_000) throw new Error('event safety limit exceeded');
    lastEventTimeSec = timeSec;
    const updated = sentinelUpdate(state, alarm, overStart, timeSec, opts);
    alarm = updated.alarm;
    overStart = updated.overStart;
  }

  return {
    engine: 'tick-1s',
    arrivals,
    completions,
    abortedServices,
    finalQueue: state.queue,
    eventCount,
    lastEventTimeSec,
    alarm,
  };
}

export function coreResult(result) {
  return {
    arrivals: result.arrivals,
    completions: result.completions,
    abortedServices: result.abortedServices,
    finalQueue: result.finalQueue,
    eventCount: result.eventCount,
    lastEventTimeSec: result.lastEventTimeSec,
    alarm: result.alarm,
  };
}
