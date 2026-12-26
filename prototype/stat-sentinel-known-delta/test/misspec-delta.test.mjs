import test from 'node:test';
import assert from 'node:assert/strict';
import { pairedEvidence } from '../evidence.mjs';
import { singleKnownEvidence } from '../single.mjs';
import { generateScaledThreeCounts } from '../rate-rng.mjs';
import { mixSeed } from '../../stat-sentinel/rng.mjs';

test('P22 grid {4,8,16,20} excludes true delta=12 and its mixture is the equal-weight logmeanexp of four branches', () => {
  const deltas = [4, 8, 16, 20];
  assert.equal(deltas.includes(12), false);
  assert.equal((deltas[0] + deltas[1] + deltas[2] + deltas[3]) / 4, 12); // mean equals truth, individual values do not
  const T = [[0.95, 0.025, 0.025], [0.025, 0.95, 0.025], [0.025, 0.025, 0.95]];
  const model = { lambdas: [8, 24, 40], T, mixDeltas: deltas, knownDelta: 8 };
  const counts = generateScaledThreeCounts(mixSeed(0x4b21a4f3, 0), { windows: 300, k: 4 });
  const paired = pairedEvidence(counts, model);
  const ells = deltas.map((delta) => singleKnownEvidence(counts, model, delta).ell);
  for (let t = 0; t < counts.length; t++) {
    const m = Math.max(...ells.map((e) => e[t]));
    const mix = m + Math.log(ells.reduce((sum, e) => sum + Math.exp(e[t] - m), 0)) - Math.log(4);
    assert.ok(Math.abs(paired.mixture[t] - mix) < 1e-12, `mixture ${t}`);
    assert.ok(Math.abs(paired.known[t] - ells[1][t]) < 1e-12, `diagnostic delta8 ${t}`);
  }
});
