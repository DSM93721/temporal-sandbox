import test from 'node:test';
import assert from 'node:assert/strict';
import { mixSeed } from '../../stat-sentinel/rng.mjs';
import { buildThreeSeedSets } from '../../stat-sentinel-three-misspec/three-rng.mjs';
import { generateScaledThreeCounts } from '../rate-rng.mjs';
import { pairedEvidence } from '../evidence.mjs';
import { singleKnownEvidence } from '../single.mjs';

const DOMAINS = { fit: 0x4b21a4f1, train: 0x4b21a4f2, test: 0x4b21a4f3, shift: 0x4b21a4f4 };

test('fresh P21 seed domains are mutually disjoint and disjoint from old THREE_DOMAINS prefixes', () => {
  const sizes = { fit: 400, train: 2000, test: 4000, shift: 1000 };
  const fresh = [];
  for (const [role, domain] of Object.entries(DOMAINS)) {
    for (let i = 0; i < sizes[role]; i++) fresh.push(mixSeed(domain, i));
  }
  assert.equal(new Set(fresh).size, fresh.length);
  const old = buildThreeSeedSets({ nFit: 400, nTrain: 1500, nTest: 4000, nShift: 1000 });
  const oldSet = new Set(Object.values(old).flat());
  assert.equal(fresh.some((x) => oldSet.has(x)), false);
});

test('fresh-domain k=4 mixture equals logmeanexp of its three single-delta ells; known equals delta12', () => {
  const T = [[0.95, 0.025, 0.025], [0.025, 0.95, 0.025], [0.025, 0.025, 0.95]];
  const model = { lambdas: [8, 24, 40], T, mixDeltas: [6, 12, 18], knownDelta: 12 };
  const counts = generateScaledThreeCounts(mixSeed(DOMAINS.shift, 0), { windows: 1100, k: 4, shiftDelta: 3, changeIndex: 720 });
  const paired = pairedEvidence(counts, model);
  const e6 = singleKnownEvidence(counts, model, 6).ell;
  const e12 = singleKnownEvidence(counts, model, 12).ell;
  const e18 = singleKnownEvidence(counts, model, 18).ell;
  for (let t = 0; t < counts.length; t++) {
    const m = Math.max(e6[t], e12[t], e18[t]);
    const mixture = m + Math.log(Math.exp(e6[t] - m) + Math.exp(e12[t] - m) + Math.exp(e18[t] - m)) - Math.log(3);
    assert.ok(Math.abs(paired.mixture[t] - mixture) < 1e-12, `mixture ${t}`);
    assert.ok(Math.abs(paired.known[t] - e12[t]) < 1e-12, `known ${t}`);
  }
});
