import test from 'node:test';
import assert from 'node:assert/strict';
import { HMM, hmmInnovations, maxStandardizedCusum, firstStandardizedCusumExceed } from '../innovation.mjs';
import { generateCorrelatedCounts } from '../../stat-sentinel-correlated/correlated-rng.mjs';

const normal = { windows: 120000, lambdaLow: 3, lambdaHigh: 9, stayProb: 0.95 };

function moments(zs) {
  let sum = 0, sq = 0, lag = 0;
  for (let i = 0; i < zs.length; i++) {
    sum += zs[i]; sq += zs[i] * zs[i];
    if (i > 0) lag += zs[i] * zs[i - 1];
  }
  const n = zs.length;
  const mean = sum / n;
  const variance = sq / n - mean * mean;
  const autocorr = (lag / (n - 1) - mean * mean) / variance;
  return { mean, sd: Math.sqrt(variance), autocorr };
}

test('HMM innovations are deterministic', () => {
  const counts = generateCorrelatedCounts(0x13572468, normal);
  const a = hmmInnovations(counts);
  const b = hmmInnovations(counts);
  assert.deepEqual(Array.from(a), Array.from(b));
});

test('normal correlated stream produces zero-mean unit-variance weakly correlated innovations', () => {
  const counts = generateCorrelatedCounts(0x13572468, normal);
  const m = moments(hmmInnovations(counts));
  assert.ok(Math.abs(m.mean) < 0.05, `mean=${m.mean}`);
  assert.ok(m.sd > 0.95 && m.sd < 1.05, `sd=${m.sd}`);
  assert.ok(Math.abs(m.autocorr) < 0.05, `autocorr=${m.autocorr}`);
});

test('sustained +3 shift produces positive innovations under the normal model', () => {
  const shifted = generateCorrelatedCounts(0x13572468, { ...normal, shiftDelta: 3, changeIndex: 100 });
  const z = hmmInnovations(shifted);
  let sum = 0, n = 0;
  for (let i = 500; i < z.length; i++) { sum += z[i]; n++; }
  assert.ok(sum / n > 0.1, `post-shift mean innovation=${sum / n}`);
});

test('standardized CUSUM accumulates positive evidence and ignores negative', () => {
  assert.equal(maxStandardizedCusum([0.2, -2, 0.4, 0.1], 0.5), 0);
  const z = [1, 1, 1, 1, 1];
  assert.ok(Math.abs(maxStandardizedCusum(z, 0.5) - 2.5) < 1e-12);
  assert.equal(firstStandardizedCusumExceed(z, 2.2, 0.5), 4);
  assert.equal(firstStandardizedCusumExceed(z, 10, 0.5), -1);
});
