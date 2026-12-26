import test from 'node:test';
import assert from 'node:assert/strict';
import { mixSeed } from '../../stat-sentinel/rng.mjs';
import { buildThreeSeedSets } from '../../stat-sentinel-three-misspec/three-rng.mjs';

const DOMAINS = { fit: 0x7e54d7c1, train: 0x7e54d7c2, test: 0x7e54d7c3, shift: 0x7e54d7c4 };

test('P25 fifth-domain seeds are disjoint from old and all earlier fresh domains', () => {
  const sizes = { fit: 200, train: 2000, test: 4000, shift: 1000 };
  const p25 = [];
  for (const [role, domain] of Object.entries(DOMAINS)) for (let i = 0; i < sizes[role]; i++) p25.push(mixSeed(domain, i));
  assert.equal(new Set(p25).size, p25.length);
  const old = buildThreeSeedSets({ nFit: 400, nTrain: 1500, nTest: 4000, nShift: 1000 });
  const prior = [[0x4b21a4f1, 400], [0x4b21a4f2, 2000], [0x4b21a4f3, 4000], [0x4b21a4f4, 1000],
    [0x5c32b5a1, 400], [0x5c32b5a2, 2000], [0x5c32b5a3, 4000], [0x5c32b5a4, 1000],
    [0x6d43c6b1, 400], [0x6d43c6b2, 2000], [0x6d43c6b3, 4000], [0x6d43c6b4, 1000]];
  const previous = new Set([
    ...Object.values(old).flat(),
    ...prior.flatMap(([domain, n]) => Array.from({ length: n }, (_, i) => mixSeed(domain, i))),
  ]);
  assert.equal(p25.some((x) => previous.has(x)), false);
});
