import test from 'node:test';
import assert from 'node:assert/strict';
import { estimateThreeStatePoissonHmm, INIT3, moments3, stationary3 } from '../em3.mjs';
import { threeMixtureLogBF, maxLikelihoodRatioCusum } from '../multi3.mjs';
import { buildThreeSeedSets, generateThreeCounts } from '../../stat-sentinel-three-misspec/three-rng.mjs';

test('stationary3 recovers uniform stationary distribution of the symmetric three-state chain', () => {
  const T = [[0.95, 0.025, 0.025], [0.025, 0.95, 0.025], [0.025, 0.025, 0.95]];
  const pi = stationary3(T);
  for (const x of pi) assert.ok(Math.abs(x - 1 / 3) < 1e-10, `pi=${x}`);
});

test('three-state EM recovers a small synthetic three-state Poisson HMM', () => {
  const seeds = buildThreeSeedSets({ nFit: 24, nTrain: 1, nTest: 1, nShift: 1 }).fit;
  const sequences = seeds.map((seed) => generateThreeCounts(seed, { windows: 1200 }));
  const fit = estimateThreeStatePoissonHmm(sequences, { init: INIT3, maxIter: 150, tol: 1e-8, patience: 2 });
  const truth = [2, 6, 10];
  for (let i = 0; i < 3; i++) assert.ok(Math.abs(fit.lambdas[i] - truth[i]) < 0.8, `lambda${i}=${fit.lambdas[i]}`);
  for (let i = 0; i < 3; i++) {
    assert.ok(Math.abs(fit.T[i][i] - 0.95) < 0.06, `stay${i}=${fit.T[i][i]}`);
    for (let j = 0; j < 3; j++) if (i !== j) assert.ok(Math.abs(fit.T[i][j] - 0.025) < 0.03, `T[${i},${j}]=${fit.T[i][j]}`);
  }
  const m = moments3(fit.lambdas, fit.T);
  assert.ok(m.mean > 5.2 && m.mean < 6.8, `mean=${m.mean}`);
  assert.ok(m.variance > 12 && m.variance < 23, `variance=${m.variance}`);
  assert.ok(fit.logLikEnd > fit.logLikStart);
});

test('three-state mixture evidence is deterministic and finite', () => {
  const T = [[0.95, 0.025, 0.025], [0.025, 0.95, 0.025], [0.025, 0.025, 0.95]];
  const model = { lambdas: [2, 6, 10], T };
  const counts = generateThreeCounts(0x2468ace0, { windows: 5000, shiftDelta: 3, changeIndex: 2000 });
  const a = threeMixtureLogBF(counts, model);
  const b = threeMixtureLogBF(counts, model);
  assert.deepEqual(Array.from(a), Array.from(b));
  assert.equal(Array.from(a).every(Number.isFinite), true);
  assert.ok(Number.isFinite(maxLikelihoodRatioCusum(a)));
});
