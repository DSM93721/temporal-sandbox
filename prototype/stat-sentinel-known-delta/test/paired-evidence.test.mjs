import test from 'node:test';
import assert from 'node:assert/strict';
import { pairedEvidence, forwardPredictiveLogLik } from '../evidence.mjs';
import { threeMixtureLogBF } from '../../stat-sentinel-three-hmm/multi3.mjs';
import { maxLikelihoodRatioCusum, firstLikelihoodRatioCusumExceed } from '../../stat-sentinel-dual-filter/dual-filter.mjs';
import { generateThreeCounts } from '../../stat-sentinel-three-misspec/three-rng.mjs';

const T = [[0.95, 0.025, 0.025], [0.025, 0.95, 0.025], [0.025, 0.025, 0.95]];
const model = { lambdas: [2, 6, 10], T };

test('paired mixture equals the original mixture implementation and known delta equals its one-alt special case', () => {
  const counts = generateThreeCounts(0x2468ace0, { windows: 1200, shiftDelta: 3, changeIndex: 720 });
  const oldMixture = threeMixtureLogBF(counts, model);
  const oldSingle = threeMixtureLogBF(counts, { ...model, altDeltas: [3] });
  const paired = pairedEvidence(counts, model);
  for (let t = 0; t < counts.length; t++) {
    assert.ok(Math.abs(paired.mixture[t] - oldMixture[t]) < 1e-12, `mixture t=${t}`);
    assert.ok(Math.abs(paired.known[t] - oldSingle[t]) < 1e-12, `known t=${t}`);
  }
});

test('known branch differs from H0 by only the delta=3 predictive likelihood', () => {
  const counts = generateThreeCounts(0x13579bdf, { windows: 600 });
  const paired = pairedEvidence(counts, model);
  const l0 = forwardPredictiveLogLik(counts, model.lambdas, model.T);
  const l3 = forwardPredictiveLogLik(counts, model.lambdas.map((x) => x + 3), model.T);
  for (let t = 0; t < counts.length; t++) assert.ok(Math.abs(paired.known[t] - (l3[t] - l0[t])) < 1e-12);
});

test('CUSUM is deterministic, finite, and does not count an exceedance before change as a post-change detection', () => {
  const ell = new Float64Array(20);
  ell[2] = 6; ell[5] = -10; ell[8] = 4; ell[9] = 4;
  assert.equal(maxLikelihoodRatioCusum(ell), 8);
  assert.equal(firstLikelihoodRatioCusumExceed(ell, 5), 2);
  assert.equal(firstLikelihoodRatioCusumExceed(ell, 8), -1);
  ell[2] = 0;
  assert.equal(firstLikelihoodRatioCusumExceed(ell, 5), 9);
});
