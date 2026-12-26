#!/usr/bin/env node
// PILOT-011: asymmetric-persistence misspecification stress on the PILOT-010 joint pipeline.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { calibrateThreshold } from '../stat-sentinel/detectors.mjs';
import { estimatePoissonHmm } from '../stat-sentinel-em/em-fit.mjs';
import { BASE, multiAlternativeLogBF, maxLikelihoodRatioCusum, firstLikelihoodRatioCusumExceed } from '../stat-sentinel-multi-alt/multi-filter.mjs';
import { buildAsymSeedSets, asymSeedSetsAreDisjoint, generateAsymCounts, ASYM } from './asym-rng.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const EVIDENCE_DIR = join(HERE, 'evidence');
mkdirSync(EVIDENCE_DIR, { recursive: true });
const started = performance.now();
const CONFIG = Object.freeze({
  windows: 4320, windowSec: 600, changeIndex: 720, detectWithinWindows: 60,
  shiftDelta: 3, nFit: 400, nTrain: 1500, nTest: 4000, nShift: 1000, targetFalseAlarmRate: 0.01,
  em: Object.freeze({
    init: Object.freeze({ lambdaLow: 1.5, lambdaHigh: 10.5, stayProb: 0.85 }),
    maxIter: 200, tol: 1e-9, patience: 2,
  }),
});
const seeds = buildAsymSeedSets(CONFIG);
const fourDisjoint = asymSeedSetsAreDisjoint(seeds);
assert.equal(fourDisjoint, true, 'asym fit/train/test/shift seeds overlap');

const fitData = seeds.fit.map((seed) => generateAsymCounts(seed, { windows: CONFIG.windows }));
const fitStarted = performance.now();
const fit = estimatePoissonHmm(fitData, { init: { ...CONFIG.em.init }, maxIter: CONFIG.em.maxIter, tol: CONFIG.em.tol, patience: CONFIG.em.patience });
const fitMs = performance.now() - fitStarted;
const estimatedModel = {
  stayProb: fit.stayProb,
  h0: { lambdaLow: fit.lambdaLow, lambdaHigh: fit.lambdaHigh },
  altDeltas: BASE.altDeltas,
};

const maxStats = new Float64Array(CONFIG.nTrain);
for (let i = 0; i < seeds.train.length; i++) {
  const counts = generateAsymCounts(seeds.train[i], { windows: CONFIG.windows });
  const ell = multiAlternativeLogBF(counts, estimatedModel);
  maxStats[i] = maxLikelihoodRatioCusum(ell);
}
const calibrated = calibrateThreshold(maxStats, CONFIG.targetFalseAlarmRate);
const threshold = calibrated.threshold;

let falseAlarms = 0;
let total = 0, ellSum = 0;
for (const seed of seeds.test) {
  const counts = generateAsymCounts(seed, { windows: CONFIG.windows });
  const ell = multiAlternativeLogBF(counts, estimatedModel);
  if (firstLikelihoodRatioCusumExceed(ell, threshold) >= 0) falseAlarms++;
  for (let t = 0; t < ell.length; t++) { ellSum += ell[t]; total++; }
}
const baselineMeanEll = ellSum / total;
const shift = {
  n: CONFIG.nShift, delta: CONFIG.shiftDelta,
  falseAlarmsBeforeChange: 0, detectedWithin60: 0, detectedEver: 0, delaysWithin60: [],
  postChangeEllCount: 0, postChangeEllSum: 0,
};
for (const seed of seeds.shift3) {
  const counts = generateAsymCounts(seed, { windows: CONFIG.windows, shiftDelta: CONFIG.shiftDelta, changeIndex: CONFIG.changeIndex });
  const ell = multiAlternativeLogBF(counts, estimatedModel);
  for (let t = CONFIG.changeIndex; t < ell.length; t++) {
    shift.postChangeEllSum += ell[t]; shift.postChangeEllCount++;
  }
  const idx = firstLikelihoodRatioCusumExceed(ell, threshold);
  if (idx >= 0 && idx < CONFIG.changeIndex) shift.falseAlarmsBeforeChange++;
  if (idx >= CONFIG.changeIndex) {
    shift.detectedEver++;
    const delay = idx - CONFIG.changeIndex;
    if (delay < CONFIG.detectWithinWindows) {
      shift.detectedWithin60++;
      shift.delaysWithin60.push(delay);
    }
  }
}
const postChangeMeanEll = shift.postChangeEllSum / shift.postChangeEllCount;
delete shift.postChangeEllSum;
delete shift.postChangeEllCount;
const elapsedMs = performance.now() - started;
const impliedMean = (fit.lambdaLow + fit.lambdaHigh) / 2;
const impliedVariance = impliedMean + (fit.lambdaHigh - fit.lambdaLow) ** 2 / 4;
const evidence = {
  pilot: 'PILOT-011-misspecified-asymmetry',
  generated_at_utc: new Date().toISOString(),
  runtime: { node: process.version, platform: process.platform, arch: process.arch, runtime_llm_calls: 0, runtime_external_dependencies: [] },
  config: CONFIG,
  trueAsymmetricWorld: ASYM,
  misspecification: 'true persistence is asymmetric P(L->H)=0.01, P(H->L)=0.09, stationary P(H)=0.1; EM/detector assume symmetric transition',
  estimatedSymmetricModel: estimatedModel,
  impliedSymmetricMarginal: { mean: impliedMean, variance: impliedVariance },
  combination: 'equal-weight H1(delta=1.5,3,4.5) predictive likelihood mixture vs fitted H0; no-reference CUSUM',
  dataSplit: { nFit: seeds.fit.length, nTrain: seeds.train.length, nTest: seeds.test.length, nShift: seeds.shift3.length, fourSeedSetsDisjoint: fourDisjoint },
  emFit: { ...fit, fitMs, fitStreamsGenerated: CONFIG.nFit },
  trainingCalibration: calibrated,
  diagnostics: { baselineEllCount: total, baselineMeanEll, shiftedPostChangeMeanEll: postChangeMeanEll },
  evaluation: {
    baseline: { n: CONFIG.nTest, falseAlarms, falseAlarmRate: falseAlarms / CONFIG.nTest },
    shift,
  },
  timing: { clock: 'node:perf_hooks performance.now', scope: 'EM fit + threshold training + held-out normal + shifted evaluation, excluding I/O', fitMs, elapsedMs },
};
const evidenceText = JSON.stringify(evidence, null, 2) + '\n';
writeFileSync(join(EVIDENCE_DIR, 'misspec-evidence.json'), evidenceText, 'utf8');
writeFileSync(join(EVIDENCE_DIR, 'misspec-evidence.sha256'),
  createHash('sha256').update(evidenceText).digest('hex') + '  misspec-evidence.json\n', 'utf8');
console.log(JSON.stringify({
  seedsDisjoint: fourDisjoint,
  em: { lambdaLow: fit.lambdaLow, lambdaHigh: fit.lambdaHigh, stayProb: fit.stayProb, converged: fit.converged, iterations: fit.iterations, logLikStart: fit.logLikStart, logLikEnd: fit.logLikEnd, fitMs },
  estimatedModel,
  impliedSymmetricMarginal: { mean: impliedMean, variance: impliedVariance },
  threshold,
  trainingFalseAlarms: calibrated.trainFalseAlarms,
  diagnostics: evidence.diagnostics,
  baselineN: CONFIG.nTest,
  baselineFalseAlarms: falseAlarms,
  baselineFalseAlarmRate: falseAlarms / CONFIG.nTest,
  shift: {
    n: shift.n, falseAlarmsBeforeChange: shift.falseAlarmsBeforeChange,
    detectedWithin60: shift.detectedWithin60, detectedEver: shift.detectedEver,
    delaysCount: shift.delaysWithin60.length,
  },
  elapsedMs,
  evidenceSha256: createHash('sha256').update(evidenceText).digest('hex'),
}, null, 2));
