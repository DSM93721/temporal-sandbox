import test from 'node:test';
import assert from 'node:assert/strict';
import { mixSeed } from '../../stat-sentinel/rng.mjs';
import { buildThreeSeedSets } from '../../stat-sentinel-three-misspec/three-rng.mjs';
import { generateScaledFourCounts } from '../four-rng.mjs';

const DOMAINS = { fit: 0x6d43c6b1, train: 0x6d43c6b2, test: 0x6d43c6b3, shift: 0x6d43c6b4 };

test('P24 fresh domains are disjoint from old, P21 and P23 domains', () => {
  const sizes = { fit: 400, train: 2000, test: 4000, shift: 1000 };
  const p24 = [];
  for (const [role, domain] of Object.entries(DOMAINS)) for (let i = 0; i < sizes[role]; i++) p24.push(mixSeed(domain, i));
  assert.equal(new Set(p24).size, p24.length);
  const old = buildThreeSeedSets({ nFit: 400, nTrain: 1500, nTest: 4000, nShift: 1000 });
  const oldSet = new Set(Object.values(old).flat());
  assert.equal(p24.some((x) => oldSet.has(x)), false);
  const priorDomains = [[0x4b21a4f1, 400], [0x4b21a4f2, 2000], [0x4b21a4f3, 4000], [0x4b21a4f4, 1000],
    [0x5c32b5a1, 400], [0x5c32b5a2, 2000], [0x5c32b5a3, 4000], [0x5c32b5a4, 1000]];
  const priorSet = new Set(priorDomains.flatMap(([domain, n]) => Array.from({ length: n }, (_, i) => mixSeed(domain, i))));
  assert.equal(p24.some((x) => priorSet.has(x)), false);
});

test('scaled four-state generator is deterministic and matches its stationary marginal mean and variance', () => {
  const streams = 40, windows = 4320, n = streams * windows, k = 4;
  let sum = 0, sumSq = 0;
  for (let i = 0; i < streams; i++) {
    const a = generateScaledFourCounts(mixSeed(DOMAINS.fit, i), { windows, k });
    const b = generateScaledFourCounts(mixSeed(DOMAINS.fit, i), { windows, k });
    assert.deepEqual(Array.from(a), Array.from(b));
    for (const x of a) { sum += x; sumSq += x * x; }
  }
  const mean = sum / n, variance = sumSq / n - mean * mean;
  const targetMean = 24, targetVariance = 208;
  // Persistence (~20-window correlation) is accounted for by the effective sample allowance.
  assert.ok(Math.abs(mean - targetMean) <= 6 * Math.sqrt(20 * targetVariance / n) + 0.1, `mean=${mean}`);
  assert.ok(Math.abs(variance - targetVariance) <= 0.10 * targetVariance + 2, `variance=${variance}`);
});
