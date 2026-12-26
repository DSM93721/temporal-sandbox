import test from 'node:test';
import assert from 'node:assert/strict';
import { BASE, multiAlternativeLogBF, maxLikelihoodRatioCusum, firstLikelihoodRatioCusumExceed } from '../multi-filter.mjs';
import { generateCorrelatedCounts } from '../../stat-sentinel-correlated/correlated-rng.mjs';

const normal = { windows: 30000, lambdaLow: 3, lambdaHigh: 9, stayProb: 0.95 };

function mean(a, from = 0) {
  let sum = 0;
  for (let i = from; i < a.length; i++) sum += a[i];
  return sum / (a.length - from);
}

test('multi-alternative log Bayes factors are deterministic and finite', () => {
  const counts = generateCorrelatedCounts(0x31415926, normal);
  const a = multiAlternativeLogBF(counts, BASE);
  const b = multiAlternativeLogBF(counts, BASE);
  assert.deepEqual(Array.from(a), Array.from(b));
  assert.equal(Array.from(a).every(Number.isFinite), true);
});

test('mixture favors H0 on normal data and H_alt after a +3 shift', () => {
  const n = generateCorrelatedCounts(0x31415926, normal);
  const s = generateCorrelatedCounts(0x31415926, { ...normal, shiftDelta: 3, changeIndex: 100 });
  const e0 = multiAlternativeLogBF(n, BASE);
  const e1 = multiAlternativeLogBF(s, BASE);
  assert.ok(mean(e0) < 0, `normal mean=${mean(e0)}`);
  assert.ok(mean(e1, 1000) > 0, `shifted mean=${mean(e1, 1000)}`);
});

test('re-exported CUSUM helper still fires on positive likelihood-ratio increments', () => {
  assert.equal(maxLikelihoodRatioCusum([0.5, -1, 1, 1]), 2);
  assert.equal(firstLikelihoodRatioCusumExceed([1, 1, 1], 2.5), 2);
});
