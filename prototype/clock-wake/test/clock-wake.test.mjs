import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULTS, SCENARIOS, simulateEventDriven, simulateTick, coreResult,
} from '../world.mjs';
import {
  REPORT_KEYS, OBSERVED_KEYS, EVIDENCE_KEYS,
  buildWakeReport, reportBytes, buildParentInbox,
} from '../boundary.mjs';

test('event-driven and tick agree on all three frozen scenarios', () => {
  for (const name of ['outage', 'quiet', 'short']) {
    const event = simulateEventDriven(SCENARIOS[name]);
    const tick = simulateTick(SCENARIOS[name]);
    assert.equal(event.engine, 'event-driven');
    assert.equal(tick.engine, 'tick-1s');
    assert.deepEqual(coreResult(event), coreResult(tick), name);
  }
});

test('event-driven simulation is deterministic', () => {
  const a = simulateEventDriven(SCENARIOS.outage);
  const b = simulateEventDriven(SCENARIOS.outage);
  assert.deepEqual(a, b);
});

test('arrival count matches the independent closed-form count', () => {
  const expected = Math.floor(DEFAULTS.horizonSec / DEFAULTS.arrivalIntervalSec) + 1;
  for (const name of ['outage', 'quiet', 'short']) {
    assert.equal(simulateEventDriven(SCENARIOS[name]).arrivals, expected);
    assert.equal(simulateTick(SCENARIOS[name]).arrivals, expected);
  }
});

test('outage wakes exactly once; quiet and short outage stay silent', () => {
  const outage = simulateEventDriven(SCENARIOS.outage);
  const quiet = simulateEventDriven(SCENARIOS.quiet);
  const short = simulateEventDriven(SCENARIOS.short);
  assert.ok(outage.alarm);
  assert.ok(outage.alarm.queueLength >= outage.alarm.threshold);
  assert.ok(outage.alarm.sustainedSimSec >= DEFAULTS.sustainSec);
  assert.equal(outage.alarm.simTimeSec, simulateTick(SCENARIOS.outage).alarm.simTimeSec);
  assert.equal(quiet.alarm, null);
  assert.equal(short.alarm, null);
});

test('wake report is bounded, whitelist-only, and contains no raw trace', () => {
  const run = simulateEventDriven(SCENARIOS.outage);
  const report = buildWakeReport(run.alarm, {
    worldId: 'queue-outage-v1',
    worldVersion: 'v1',
    replayRef: '0123456789abcdef',
    eventCount: run.eventCount,
    arrivals: run.arrivals,
    completions: run.completions,
  });
  assert.deepEqual(Object.keys(report), [...REPORT_KEYS]);
  assert.deepEqual(Object.keys(report.observed), [...OBSERVED_KEYS]);
  assert.deepEqual(Object.keys(report.evidence), [...EVIDENCE_KEYS]);
  assert.ok(reportBytes(report) <= 512);
  assert.equal(Array.isArray(report.events), false);
  assert.equal('trajectory' in report, false);
  assert.equal(buildWakeReport(null, {}), null);
  assert.equal(buildParentInbox([report]).messages.length, 1);
});
