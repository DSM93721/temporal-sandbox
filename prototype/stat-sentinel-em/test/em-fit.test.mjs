import test from 'node:test';
import assert from 'node:assert/strict';
import { FIT_DOMAIN, buildFitSeeds, fitStreams, estimatePoissonHmm } from '../em-fit.mjs';

test('fit seeds are deterministic and distinct', () => {
  const a = buildFitSeeds(400);
  assert.equal(a.length, 400);
  assert.equal(new Set(a).size, 400);
  assert.deepEqual(a, buildFitSeeds(400));
  assert.equal(typeof FIT_DOMAIN, 'number');
});

test('Baum-Welch recovers a small synthetic two-state Poisson HMM', () => {
  const sequences = fitStreams(24, 1500, 4, 10, 0.9);
  const fit = estimatePoissonHmm(sequences, {
    init: { lambdaLow: 1.5, lambdaHigh: 12, stayProb: 0.7 },
    maxIter: 80, tol: 1e-8, patience: 2,
  });
  assert.ok(Math.abs(fit.lambdaLow - 4) < 0.6, `lambdaLow=${fit.lambdaLow}`);
  assert.ok(Math.abs(fit.lambdaHigh - 10) < 0.8, `lambdaHigh=${fit.lambdaHigh}`);
  assert.ok(Math.abs(fit.stayProb - 0.9) < 0.06, `stayProb=${fit.stayProb}`);
  assert.ok(fit.logLikEnd > fit.logLikStart);
  assert.ok(Number.isFinite(fit.logLikEnd));
});
