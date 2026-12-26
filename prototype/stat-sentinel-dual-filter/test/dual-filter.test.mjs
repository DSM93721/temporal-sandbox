import test from 'node:test';
import assert from 'node:assert/strict';
import { DUAL, dualFilterLogBF, maxLikelihoodRatioCusum, firstLikelihoodRatioCusumExceed } from '../dual-filter.mjs';
import { generateCorrelatedCounts } from '../../stat-sentinel-correlated/correlated-rng.mjs';

const normal = { windows: 120000, lambdaLow: 3, lambdaHigh: 9, stayProb: 0.95 };

function mean(a, from = 0) {
  let sum = 0;
  for (let i = from; i < a.length; i++) sum += a[i];
  return sum / (a.length - from);
}

test('dual-filter log Bayes factors are deterministic and finite', () => {
  const counts = generateCorrelatedCounts(0x24681357, normal);
  const a = dualFilterLogBF(counts, DUAL);
  const b = dualFilterLogBF(counts, DUAL);
  assert.deepEqual(Array.from(a), Array.from(b));
  assert.equal(Array.from(a).every(Number.isFinite), true);
});

test('normal data favors H0; sustained +3 data favors H1', () => {
  const normalCounts = generateCorrelatedCounts(0x24681357, normal);
  const shiftedCounts = generateCorrelatedCounts(0x24681357, { ...normal, shiftDelta: 3, changeIndex: 500 });
  const e0 = dualFilterLogBF(normalCounts, DUAL);
  const e1 = dualFilterLogBF(shiftedCounts, DUAL);
  assert.ok(mean(e0) < 0, `normal mean ell=${mean(e0)}`);
  assert.ok(mean(e1, 1000) > 0, `shifted mean ell=${mean(e1, 1000)}`);
});

test('likelihood-ratio CUSUM resets on negative increments and alarms on sustained positive', () => {
  assert.ok(Math.abs(maxLikelihoodRatioCusum([0.2, -2, 0.4, 0.1]) - 0.5) < 1e-12);
  assert.ok(Math.abs(maxLikelihoodRatioCusum([1, 1, 1, 1, 1]) - 5) < 1e-12);
  assert.equal(firstLikelihoodRatioCusumExceed([1, 1, 1, 1, 1], 4.2), 4);
  assert.equal(firstLikelihoodRatioCusumExceed([0.1, -1, 0.2], 1), -1);
});
