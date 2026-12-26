import test from 'node:test';
import assert from 'node:assert/strict';
import { estimateGeneralPoissonHmm, GENERAL_INIT, impliedMoments } from '../asym-em.mjs';
import { asymmetricMixtureLogBF, maxLikelihoodRatioCusum } from '../asym-multi.mjs';
import { buildAsymSeedSets, generateAsymCounts } from '../../stat-sentinel-misspec/asym-rng.mjs';

test('general EM recovers a small asymmetric two-state Poisson HMM', () => {
  const seeds = buildAsymSeedSets({ nFit: 24, nTrain: 1, nTest: 1, nShift: 1 }).fit;
  const sequences = seeds.map((seed) => generateAsymCounts(seed, { windows: 1200 }));
  const fit = estimateGeneralPoissonHmm(sequences, { init: GENERAL_INIT, maxIter: 120, tol: 1e-8, patience: 2 });
  assert.ok(Math.abs(fit.lambdaLow - 5) < 0.6, `lambdaLow=${fit.lambdaLow}`);
  assert.ok(Math.abs(fit.lambdaHigh - 15) < 1.2, `lambdaHigh=${fit.lambdaHigh}`);
  assert.ok(Math.abs(fit.stayLow - 0.99) < 0.025, `stayLow=${fit.stayLow}`);
  assert.ok(Math.abs(fit.stayHigh - 0.91) < 0.06, `stayHigh=${fit.stayHigh}`);
  assert.ok(fit.stayLow > fit.stayHigh);
  const m = impliedMoments(fit);
  assert.ok(m.stationaryHigh > 0.04 && m.stationaryHigh < 0.2, `piH=${m.stationaryHigh}`);
  assert.ok(m.mean > 5.3 && m.mean < 6.7, `mean=${m.mean}`);
  assert.ok(m.variance > 9 && m.variance < 22, `variance=${m.variance}`);
});

test('asymmetric multi-alternative log Bayes factors are deterministic and finite', () => {
  const model = { lambdaLow: 5, lambdaHigh: 15, stayLow: 0.99, stayHigh: 0.91 };
  const counts = generateAsymCounts(0x1234abcd, { windows: 5000, shiftDelta: 3, changeIndex: 2000 });
  const a = asymmetricMixtureLogBF(counts, model);
  const b = asymmetricMixtureLogBF(counts, model);
  assert.deepEqual(Array.from(a), Array.from(b));
  assert.equal(Array.from(a).every(Number.isFinite), true);
  assert.ok(Number.isFinite(maxLikelihoodRatioCusum(a)));
});
