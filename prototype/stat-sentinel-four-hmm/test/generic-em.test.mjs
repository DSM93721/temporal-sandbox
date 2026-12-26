import test from 'node:test';
import assert from 'node:assert/strict';
import { estimatePoissonHmm, quantileInit, stationary, moments, forwardPredictiveLogLik } from '../generic-em.mjs';
import { pairedEvidence, streamLogLik } from '../hmm-evidence.mjs';
import { generateScaledFourCounts } from '../../stat-sentinel-known-delta/four-rng.mjs';
import { generateScaledThreeCounts } from '../../stat-sentinel-known-delta/rate-rng.mjs';
import { mixSeed } from '../../stat-sentinel/rng.mjs';

function bruteLogLik(counts, lambdas, T) {
  const K = lambdas.length;
  const pi = stationary(T);
  let total = 0;
  function walk(t, state, prob) {
    if (t === counts.length) { total += prob; return; }
    for (let j = 0; j < K; j++) {
      const lambda = lambdas[j], x = counts[t];
      let lf = 0; for (let z = 2; z <= x; z++) lf += Math.log(z);
      const emit = Math.exp(-lambda + x * Math.log(lambda) - lf);
      const trans = t === 0 ? pi[j] : T[state][j];
      walk(t + 1, j, prob * trans * emit);
    }
  }
  walk(0, 0, 1);
  return Math.log(total);
}

test('forward predictive likelihood matches brute-force path sum', () => {
  const lambdas = [1.7, 4.3, 7.9];
  const T = [[0.88, 0.07, 0.05], [0.06, 0.86, 0.08], [0.04, 0.09, 0.87]];
  const counts = [0, 3, 7, 2, 5, 1];
  const lp = forwardPredictiveLogLik(counts, lambdas, T);
  const got = lp.reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(got - bruteLogLik(counts, lambdas, T)) < 1e-11);
});

test('data-driven four-state EM recovers a normalized 3-state world when asked for 4', () => {
  const seeds = Array.from({ length: 20 }, (_, i) => mixSeed(0x3a71c001, i));
  const sequences = seeds.map((seed) => generateScaledThreeCounts(seed, { windows: 1200, k: 1 }));
  const init = quantileInit(sequences, 4);
  const fit = estimatePoissonHmm(sequences, { init, maxIter: 180, tol: 1e-8, patience: 2 });
  assert.equal(fit.lambdas.length, 4);
  assert.ok(fit.stationary.reduce((a, b) => a + b, 0) > 0.999999);
  assert.ok(fit.lambdas.every((x, i) => i === 0 || x >= fit.lambdas[i - 1]));
  assert.ok(fit.totalLogLik >= fit.logLikStart * fit.totalWindows - 1e-5);
});

test('data-driven four-state EM recovers synthetic [2,4,7,11] HMM', () => {
  const seeds = Array.from({ length: 24 }, (_, i) => mixSeed(0x4b71c001, i));
  const sequences = seeds.map((seed) => generateScaledFourCounts(seed, { windows: 1200, k: 1 }));
  const init = quantileInit(sequences, 4);
  const fit = estimatePoissonHmm(sequences, { init, maxIter: 200, tol: 1e-8, patience: 2 });
  const truth = [2, 4, 7, 11];
  for (let i = 0; i < 4; i++) {
    assert.ok(Math.abs(fit.lambdas[i] - truth[i]) < 1.2, `lambda${i}=${fit.lambdas[i]}`);
    assert.ok(Math.abs(fit.T[i][i] - 0.95) < 0.07, `stay${i}=${fit.T[i][i]}`);
  }
  const m = moments(fit.lambdas, fit.T);
  assert.ok(m.mean > 4.8 && m.mean < 7.2, `mean=${m.mean}`);
});

test('generic evidence is finite and model-size agnostic', () => {
  const fit = { lambdas: [8, 16, 28, 44], T: Array.from({ length: 4 }, (_, i) => Array.from({ length: 4 }, (_, j) => i === j ? 0.95 : 0.05 / 3)) };
  const counts = generateScaledFourCounts(0x4c01, { windows: 800, k: 4 });
  const model = { ...fit, mixDeltas: [8, 10, 14, 16], knownDelta: 10 };
  const e1 = pairedEvidence(counts, model);
  const e2 = pairedEvidence(counts, model);
  assert.equal(Array.from(e1.mixture).every(Number.isFinite), true);
  assert.equal(Array.from(e1.known).every(Number.isFinite), true);
  assert.deepEqual(Array.from(e1.mixture), Array.from(e2.mixture));
  assert.ok(Number.isFinite(streamLogLik(counts, fit.lambdas, fit.T)));
});
