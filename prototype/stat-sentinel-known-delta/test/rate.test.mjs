import test from 'node:test';
import assert from 'node:assert/strict';
import { mulberry32 } from '../../stat-sentinel/rng.mjs';
import { poissonFast, generateScaledThreeCounts } from '../rate-rng.mjs';
import { singleKnownEvidence } from '../single.mjs';
import { pairedEvidence } from '../evidence.mjs';
import { generateThreeCounts } from '../../stat-sentinel-three-misspec/three-rng.mjs';

test('PTRS and Knuth Poisson samplers have the target mean and variance at representative rates', () => {
  for (const lambda of [2, 8, 12, 24, 40, 80]) {
    const n = 120000, u = mulberry32(0x1234abcd ^ Math.imul(lambda, 2654435761));
    let sum = 0, sumSq = 0;
    for (let i = 0; i < n; i++) {
      const x = poissonFast(u, lambda);
      assert.ok(Number.isInteger(x) && x >= 0);
      sum += x; sumSq += x * x;
    }
    const mean = sum / n, variance = sumSq / n - mean * mean;
    assert.ok(Math.abs(mean - lambda) <= 5 * Math.sqrt(lambda / n), `mean ${lambda}: ${mean}`);
    assert.ok(Math.abs(variance - lambda) <= 6 * lambda * Math.sqrt(2 / n), `variance ${lambda}: ${variance}`);
  }
});

test('scaled generator is deterministic and its stationary marginal mean/variance match the rate-scaled HMM', () => {
  for (const k of [2, 4, 8]) {
    const streams = 30, windows = 4320, n = streams * windows;
    let sum = 0, sumSq = 0;
    for (let i = 0; i < streams; i++) {
      const a = generateScaledThreeCounts(0x51a7e502 + i, { windows, k });
      const b = generateScaledThreeCounts(0x51a7e502 + i, { windows, k });
      assert.deepEqual(Array.from(a), Array.from(b));
      for (const x of a) { sum += x; sumSq += x * x; }
    }
    const mean = sum / n, variance = sumSq / n - mean * mean;
    const targetMean = 6 * k;
    const targetVariance = 6 * k + (32 / 3) * k * k;
    // State persistence (~20-window correlation) reduces the effective sample; allow for that autocorrelation.
    assert.ok(Math.abs(mean - targetMean) <= 6 * Math.sqrt(20 * targetVariance / n) + 0.1, `k=${k} mean=${mean}`);
    assert.ok(Math.abs(variance - targetVariance) <= 0.10 * targetVariance + 1.0, `k=${k} var=${variance}`);
  }
});

test('single known-delta CUSUM matches the P17 known branch window by window', () => {
  const T = [[0.95, 0.025, 0.025], [0.025, 0.95, 0.025], [0.025, 0.025, 0.95]];
  const model = { lambdas: [1.9963687648295556, 6.004512228340472, 10.00605472311017], T };
  const counts = generateThreeCounts(0x2468ace0, { windows: 1500, shiftDelta: 3, changeIndex: 720 });
  const ref = pairedEvidence(counts, model);
  const got = singleKnownEvidence(counts, model, 3);
  for (let t = 0; t < counts.length; t++) {
    assert.ok(Math.abs(got.ell[t] - ref.known[t]) < 1e-12, `ell ${t}`);
    const s = Math.max(0, (t === 0 ? 0 : got.cusum[t - 1]) + ref.known[t]);
    assert.ok(Math.abs(got.cusum[t] - s) < 1e-12, `cusum ${t}`);
  }
});
