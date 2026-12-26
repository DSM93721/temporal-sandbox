import test from 'node:test';
import assert from 'node:assert/strict';
import { FAULTS, WORLD, simulateFault } from '../sandbox-model.mjs';
import { buildChallengeArtifacts } from '../make-challenge.mjs';
import { gradeReport } from '../score.mjs';

test('all three hidden faults trigger an alert and yield 26 hourly telemetry rows', () => {
  for (const fault of FAULTS) {
    const run = simulateFault(fault);
    assert.ok(run.alarm, fault);
    assert.equal(run.telemetry.hourly.length, 26, fault);
    assert.ok(run.telemetry.event_sample_after_fault_onset.length > 0, fault);
  }
});

test('telemetry patterns distinguish outage, burst, and slowdown without labels', () => {
  const outage = simulateFault('server_outage');
  assert.ok(outage.telemetry.health_events.some((e) => e.status === 'server_down'));
  assert.equal(outage.telemetry.health_events.some((e) => e.status === 'server_up'), false);
  const outagePost = outage.telemetry.hourly.filter((r) => r.hour_start_s >= WORLD.faultStartSec);
  assert.equal(outagePost.reduce((s, r) => s + r.completions, 0), 0);
  assert.ok(outagePost.reduce((s, r) => s + r.arrivals, 0) > 0);

  const burst = simulateFault('arrival_burst');
  assert.equal(burst.telemetry.health_events.length, 0);
  const burstFirstHour = burst.telemetry.hourly.find((r) => r.hour_start_s === WORLD.faultStartSec);
  assert.equal(burstFirstHour.arrivals, 60);
  assert.ok(burstFirstHour.completions > 0);

  const slowdown = simulateFault('service_slowdown');
  assert.equal(slowdown.telemetry.health_events.length, 0);
  const slowPost = slowdown.telemetry.hourly.filter((r) => r.hour_start_s >= WORLD.faultStartSec);
  const slowArrivals = slowPost.reduce((s, r) => s + r.arrivals, 0);
  const slowCompletions = slowPost.reduce((s, r) => s + r.completions, 0);
  assert.ok(slowCompletions > 0 && slowCompletions < slowArrivals);
});

test('child-facing bundle contains evidence but no explicit fault label', () => {
  for (const fault of FAULTS) {
    const { bundle, key } = buildChallengeArtifacts(fault, 'test-challenge-id');
    const text = JSON.stringify(bundle);
    for (const label of FAULTS) assert.equal(text.includes(label), false, `${label} leaked`);
    assert.equal(key.fault_type, fault);
    assert.ok(bundle.wake_report.schema === 'ts.wake.v0');
  }
});

test('scorer accepts a correct bounded evidence-bearing report', () => {
  const key = { fault_type: 'arrival_burst' };
  const report = JSON.stringify({
    diagnosis: 'arrival_burst',
    confidence: 0.86,
    evidence: [
      'Hourly arrivals jump from 12 before the alert to 60 at hour_start_s 432000.',
      'Completions continue at about 15 per hour; health_events is empty.',
    ],
    notes: 'Sharp arrival increase with healthy service.',
  });
  const score = gradeReport(report, key);
  assert.equal(score.schema_valid, true);
  assert.equal(score.evidence_ok, true);
  assert.equal(score.diagnosis_correct, true);
  assert.equal(score.overall_pass, true);
});

test('scorer rejects wrong, unsupported, malformed, or over-budget answers', () => {
  const key = { fault_type: 'server_outage' };
  const good = {
    diagnosis: 'server_outage',
    confidence: 0.9,
    evidence: ['At t=432000 a server_down event occurs.', 'Completions are zero for 24 hourly rows.'],
  };
  assert.equal(gradeReport(JSON.stringify(good), key).overall_pass, true);
  assert.equal(gradeReport(JSON.stringify({ ...good, diagnosis: 'arrival_burst' }), key).overall_pass, false);
  assert.equal(gradeReport(JSON.stringify({ ...good, evidence: ['No completions after the alert.'] }), key).overall_pass, false);
  assert.equal(gradeReport('not json', key).overall_pass, false);
  assert.equal(gradeReport(JSON.stringify({ ...good, extra: 1 }), key).overall_pass, false);
  const long = { ...good, notes: Array.from({ length: 200 }, (_, i) => `word${i}`).join(' ') };
  assert.equal(gradeReport(JSON.stringify(long), key).within_word_budget, false);
});
