import test from 'node:test';
import assert from 'node:assert/strict';
import { simulateP30Scenario } from '../p30-model.mjs';
import { gradeP30Report } from '../p30-score.mjs';

test('nominal quiet and brief spike do not alarm; ambiguous scenarios do', () => {
  for (const s of ['nominal_quiet', 'brief_spike_no_alarm']) {
    const r = simulateP30Scenario(s);
    assert.equal(r.alarm, null, s);
    assert.equal(r.telemetry.hourly.length, 26, s);
  }
  for (const s of ['mixed_moderate', 'mixed_outage_burst']) {
    const r = simulateP30Scenario(s);
    assert.ok(r.alarm && r.alarm.sustainedSimSec >= 600, s);
  }
});

test('P30 scorer accepts abstention for ambiguous alarm but not for a standard fault', () => {
  const ambiguousKey = { expected_diagnosis: 'inconclusive' };
  const abstain = JSON.stringify({ diagnosis: 'inconclusive', confidence: 0.8, evidence: ['arrivals 20/h', 'completions 11/h'] });
  const guess = JSON.stringify({ diagnosis: 'service_slowdown', confidence: 0.8, evidence: ['arrivals 20/h', 'completions 11/h'] });
  assert.equal(gradeP30Report(abstain, ambiguousKey).overall_pass, true);
  assert.equal(gradeP30Report(guess, ambiguousKey).overall_pass, false);
  const standardKey = { fault_type: 'arrival_burst' };
  assert.equal(gradeP30Report(abstain, standardKey).overall_pass, false);
  assert.equal(gradeP30Report(guess, standardKey).overall_pass, false);
});

test('P30 scorer enforces schema, evidence, numeric anchor, and word budget', () => {
  const key = { fault_type: 'server_outage' };
  const good = JSON.stringify({ diagnosis: 'server_outage', confidence: 0.9,
    evidence: ['health event server_down at 432000s', 'completions 0 for two hours'] });
  assert.equal(gradeP30Report(good, key).overall_pass, true);
  const noNumber = JSON.stringify({ diagnosis: 'server_outage', confidence: 0.9, evidence: ['server down', 'no completions'] });
  assert.equal(gradeP30Report(noNumber, key).overall_pass, false);
  const oneNumeric = JSON.stringify({ diagnosis: 'server_outage', confidence: 0.9, evidence: ['server_down at 432000s', 'no completions observed'] });
  assert.equal(gradeP30Report(oneNumeric, key).overall_pass, false);
  const tooLong = JSON.stringify({ diagnosis: 'server_outage', confidence: 0.9,
    evidence: ['server_down at 432000s', 'completions 0'], notes: Array(180).fill('word').join(' ') });
  assert.equal(gradeP30Report(tooLong, key).overall_pass, false);
});
