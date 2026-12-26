import test from 'node:test';
import assert from 'node:assert/strict';
import { mixSeed } from '../../stat-sentinel/rng.mjs';
import { buildThreeSeedSets } from '../../stat-sentinel-three-misspec/three-rng.mjs';
import { generateScaledThreeCounts } from '../rate-rng.mjs';
import { pairedEvidence } from '../evidence.mjs';
import { singleKnownEvidence } from '../single.mjs';

const DOMAINS = { fit: 0x5c32b5a1, train: 0x5c32b5a2, test: 0x5c32b5a3, shift: 0x5c32b5a4 };

test('P23 fresh domains are disjoint from old domains and P21 domains', () => {
  const sizes = { fit: 400, train: 2000, test: 4000, shift: 1000 };
  const p23 = [];
  for (const [role, domain] of Object.entries(DOMAINS)) for (let i = 0; i < sizes[role]; i++) p23.push(mixSeed(domain, i));
  assert.equal(new Set(p23).size, p23.length);
  const old = buildThreeSeedSets({ nFit: 400, nTrain: 1500, nTest: 4000, nShift: 1000 });
  const oldSet = new Set(Object.values(old).flat());
  assert.equal(p23.some((x) => oldSet.has(x)), false);
  const p21Domains = [[0x4b21a4f1, 400], [0x4b21a4f2, 2000], [0x4b21a4f3, 4000], [0x4b21a4f4, 1000]];
  const p21Set = new Set(p21Domains.flatMap(([domain, n]) => Array.from({ length: n }, (_, i) => mixSeed(domain, i))));
  assert.equal(p23.some((x) => p21Set.has(x)), false);
});

test('narrow grid {8,10,14,16} excludes 12 and equals equal-weight logmeanexp of its four branches', () => {
  const deltas = [8, 10, 14, 16];
  assert.equal(deltas.includes(12), false);
  const T = [[0.95, 0.025, 0.025], [0.025, 0.95, 0.025], [0.025, 0.025, 0.95]];
  const model = { lambdas: [8, 24, 40], T, mixDeltas: deltas, knownDelta: 10 };
  const counts = generateScaledThreeCounts(mixSeed(DOMAINS.shift, 0), { windows: 350, k: 4, shiftDelta: 3, changeIndex: 200 });
  const paired = pairedEvidence(counts, model);
  const ells = deltas.map((delta) => singleKnownEvidence(counts, model, delta).ell);
  for (let t = 0; t < counts.length; t++) {
    const m = Math.max(...ells.map((e) => e[t]));
    const mix = m + Math.log(ells.reduce((sum, e) => sum + Math.exp(e[t] - m), 0)) - Math.log(4);
    assert.ok(Math.abs(paired.mixture[t] - mix) < 1e-12, `mixture ${t}`);
  }
});
