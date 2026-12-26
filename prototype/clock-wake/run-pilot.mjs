#!/usr/bin/env node
// PILOT-001 runner: correctness, controls, bounded wake packet, and timing evidence.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  DEFAULTS, SCENARIOS, simulateEventDriven, simulateTick, coreResult,
} from './world.mjs';
import {
  REPORT_KEYS, OBSERVED_KEYS, EVIDENCE_KEYS,
  buildWakeReport, reportBytes, buildParentInbox,
} from './boundary.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const EVIDENCE_DIR = join(HERE, 'evidence');
mkdirSync(EVIDENCE_DIR, { recursive: true });
const sha256 = (text) => createHash('sha256').update(text).digest('hex');

const scenarioEvidence = {};
for (const name of ['outage', 'quiet', 'short']) {
  const options = SCENARIOS[name];
  const eventResult = simulateEventDriven(options);
  const tickResult = simulateTick(options);
  const equal = JSON.stringify(coreResult(eventResult)) === JSON.stringify(coreResult(tickResult));
  assert.equal(equal, true, `event-driven and tick differ for ${name}`);
  scenarioEvidence[name] = {
    options,
    eventDriven: eventResult,
    tick: tickResult,
    coreEqual: equal,
  };
}

const deterministicRepeat =
  JSON.stringify(simulateEventDriven(SCENARIOS.outage)) ===
  JSON.stringify(scenarioEvidence.outage.eventDriven);
assert.equal(deterministicRepeat, true);

const independentArrivalsFormula = Math.floor(DEFAULTS.horizonSec / DEFAULTS.arrivalIntervalSec) + 1;
for (const name of ['outage', 'quiet', 'short']) {
  assert.equal(scenarioEvidence[name].eventDriven.arrivals, independentArrivalsFormula);
}

const outage = scenarioEvidence.outage.eventDriven;
assert.equal(scenarioEvidence.quiet.eventDriven.alarm, null);
assert.equal(scenarioEvidence.short.eventDriven.alarm, null);
assert.notEqual(outage.alarm, null);

const replayRef = sha256(JSON.stringify(SCENARIOS.outage)).slice(0, 16);
const report = buildWakeReport(outage.alarm, {
  worldId: 'queue-outage-v1',
  worldVersion: 'v1',
  replayRef,
  eventCount: outage.eventCount,
  arrivals: outage.arrivals,
  completions: outage.completions,
  reportBudgetBytes: 512,
});
assert.deepEqual(Object.keys(report), [...REPORT_KEYS]);
assert.deepEqual(Object.keys(report.observed), [...OBSERVED_KEYS]);
assert.deepEqual(Object.keys(report.evidence), [...EVIDENCE_KEYS]);
const bytes = reportBytes(report);
assert.ok(bytes <= 512, `report is ${bytes} B`);
assert.equal('events' in report, false);
assert.equal('trajectory' in report, false);
const parentInbox = buildParentInbox([report]);
assert.equal(parentInbox.messages.length, 1);

function timed(fn, options) {
  const start = performance.now();
  const result = fn(options);
  const ms = performance.now() - start;
  return { ms, result };
}

const outageOptions = SCENARIOS.outage;
for (let i = 0; i < 3; i++) {
  timed(simulateEventDriven, outageOptions);
  timed(simulateTick, outageOptions);
}

const pairs = [];
for (let i = 0; i < 9; i++) {
  const event = timed(simulateEventDriven, outageOptions);
  const tick = timed(simulateTick, outageOptions);
  assert.deepEqual(coreResult(event.result), coreResult(tick.result));
  pairs.push({
    pair: i + 1,
    event_ms: event.ms,
    tick_ms: tick.ms,
  });
}

const evidence = {
  pilot: 'PILOT-001-clock-wake',
  generated_at_utc: new Date().toISOString(),
  runtime: {
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    runtime_llm_calls: 0,
    runtime_external_dependencies: [],
  },
  model: DEFAULTS,
  scenarios: scenarioEvidence,
  checks: {
    core_equal_all_three: true,
    deterministic_repeat: deterministicRepeat,
    independent_arrivals_formula: independentArrivalsFormula,
    quiet_alarm_count: scenarioEvidence.quiet.eventDriven.alarm === null ? 0 : 1,
    short_alarm_count: scenarioEvidence.short.eventDriven.alarm === null ? 0 : 1,
    outage_alarm_count: outage.alarm === null ? 0 : 1,
  },
  wake_report: {
    report,
    bytes,
    budget_bytes: 512,
    top_level_keys: Object.keys(report),
    parent_inbox_messages: parentInbox.messages.length,
  },
  timing: {
    clock: 'node:perf_hooks performance.now',
    scope: 'one complete simulation call, excluding process start, imports, I/O',
    warmup_pairs: 3,
    measured_pairs: pairs.length,
    pairs,
  },
};

const evidenceText = JSON.stringify(evidence, null, 2) + '\n';
writeFileSync(join(EVIDENCE_DIR, 'clock-wake-evidence.json'), evidenceText, 'utf8');
writeFileSync(join(EVIDENCE_DIR, 'parent-inbox.json'), JSON.stringify(parentInbox, null, 2) + '\n', 'utf8');
writeFileSync(
  join(EVIDENCE_DIR, 'clock-wake-evidence.sha256'),
  sha256(evidenceText) + '  clock-wake-evidence.json\n',
  'utf8',
);

console.log(JSON.stringify({
  checks: evidence.checks,
  outage: outage,
  quiet_alarm: scenarioEvidence.quiet.eventDriven.alarm,
  short_alarm: scenarioEvidence.short.eventDriven.alarm,
  report_bytes: bytes,
  report,
  timing_pairs: pairs,
  evidence_sha256: sha256(evidenceText),
}, null, 2));
