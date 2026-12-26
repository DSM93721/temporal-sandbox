import test from 'node:test';
import assert from 'node:assert/strict';
import { mixSeed } from '../../stat-sentinel/rng.mjs';
import { buildThreeSeedSets } from '../../stat-sentinel-three-misspec/three-rng.mjs';
import { generateScaledFourCounts } from '../four-rng.mjs';

const DOMAINS = { fit: 0x8f65e8d1, train: 0x8f65e8d2, test: 0x8f65e8d3, shift: 0x8f65e8d4 };

test('P26 sixth-domain seeds are disjoint from old and every prior fresh domain', () => {
  const sizes = { fit: 200, train: 2000, test: 4000, shift: 1000 };
  const p26 = [];
  for (const [role, domain] of Object.entries(DOMAINS)) for (let i = 0; i < sizes[role]; i++) p26.push(mixSeed(domain, i));
  assert.equal(new Set(p26).size, p26.length);
  const old = buildThreeSeedSets({ nFit: 400, nTrain: 1500, nTest: 4000, nShift: 1000 });
  const prior = [[0x4b21a4f1, 400], [0x4b21a4f2, 2000], [0x4b21a4f3, 4000], [0x4b21a4f4, 1000],
    [0x5c32b5a1, 400], [0x5c32b5a2, 2000], [0x5c32b5a3, 4000], [0x5c32b5a4, 1000],
    [0x6d43c6b1, 400], [0x6d43c6b2, 2000], [0x6d43c6b3, 4000], [0x6d43c6b4, 1000],
    [0x7e54d7c1, 200], [0x7e54d7c2, 2000], [0x7e54d7c3, 4000], [0x7e54d7c4, 1000]];
  const previous = new Set([...Object.values(old).flat(), ...prior.flatMap(([domain, n]) => Array.from({ length: n }, (_, i) => mixSeed(domain, i)))]);
  assert.equal(p26.some((x) => previous.has(x)), false);
});

test('four-state k=8 generator has finite deterministic output near target mean', () => {
  const windows = 4320, streams = 10, k = 8;
  let sum = 0, n = 0;
  for (let i = 0; i < streams; i++) {
    const a = generateScaledFourCounts(mixSeed(DOMAINS.fit, i), { windows, k });
    const b = generateScaledFourCounts(mixSeed(DOMAINS.fit, i), { windows, k });
    assert.deepEqual(Array.from(a), Array.from(b));
    for (const x of a) { assert.ok(Number.isFinite(x) && x >= 0); sum += x; n++; }
  }
  const mean = sum / n;
  assert.ok(Math.abs(mean - 48) <= 6 * Math.sqrt(20 * 784 / n) + 0.1, `mean=${mean}`);
});
