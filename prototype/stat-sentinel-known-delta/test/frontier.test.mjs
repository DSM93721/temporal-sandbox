import test from 'node:test';
import assert from 'node:assert/strict';
import { calibrateThreshold } from '../../stat-sentinel/detectors.mjs';
import { firstAbove } from '../restart.mjs';

test('calibrated thresholds are nonincreasing as the nominal per-stream false-alarm budget increases', () => {
  const maxima = new Float64Array(1000);
  for (let i = 0; i < maxima.length; i++) maxima[i] = i;
  const alphas = [0.005, 0.01, 0.02, 0.05, 0.10, 0.20];
  const levels = alphas.map((alpha) => calibrateThreshold(maxima, alpha));
  assert.deepEqual(levels.map((x) => x.allowed), [5, 10, 20, 50, 100, 200]);
  for (let i = 1; i < levels.length; i++) assert.ok(levels[i].threshold <= levels[i - 1].threshold);
  assert.equal(levels[0].threshold, 994);
  assert.equal(levels[0].trainFalseAlarms, 5);
});

test('firstAbove uses strict greater-than and returns zero-based time', () => {
  assert.equal(firstAbove(new Float64Array([0, 1, 5, 5, 6]), 5), 4);
  assert.equal(firstAbove(new Float64Array([0, 1, 5]), 5), -1);
});
