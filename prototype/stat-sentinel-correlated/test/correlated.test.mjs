import test from 'node:test';
import assert from 'node:assert/strict';
import { CORR_DOMAINS, generateCorrelatedCounts, buildCorrelatedSeedSets, seedSetsAreDisjoint } from '../correlated-rng.mjs';

const BASE = { windows: 200000, lambdaLow: 3, lambdaHigh: 9, stayProb: 0.95 };

function moments(counts) {
  let sum = 0, sq = 0;
  for (const x of counts) { sum += x; sq += x * x; }
  const mean = sum / counts.length;
  return { n: counts.length, mean, variance: sq / counts.length - mean * mean };
}

test('correlated count stream is reproducible for a fixed seed', () => {
  const opts = { windows: 500, lambdaLow: 3, lambdaHigh: 9, stayProb: 0.95, shiftDelta: 3, changeIndex: 250 };
  const a = generateCorrelatedCounts(CORR_DOMAINS.test, opts);
  const b = generateCorrelatedCounts(CORR_DOMAINS.test, opts);
  assert.deepEqual(Array.from(a), Array.from(b));
});

test('seed domains for training, held-out and shift do not overlap', () => {
  const sets = buildCorrelatedSeedSets({ nTrain: 3000, nTest: 5000, nShift: 1000 });
  assert.equal(seedSetsAreDisjoint(sets), true);
});

test('normal marginal mean stays near 6 while variance is overdispersed', () => {
  const m = moments(generateCorrelatedCounts(0x12345678, BASE));
  assert.ok(m.mean > 5.75 && m.mean < 6.25, `mean=${m.mean}`);
  assert.ok(m.variance > 12 && m.variance < 18, `variance=${m.variance}`);
  assert.ok(m.variance > m.mean + 5, 'variance should exceed Poisson mean substantially');
});

test('shift raises both latent rates: marginal mean moves toward 9', () => {
  const m = moments(generateCorrelatedCounts(0x12345678, { ...BASE, shiftDelta: 3, changeIndex: 0 }));
  assert.ok(m.mean > 8.7 && m.mean < 9.3, `mean=${m.mean}`);
});
