#!/usr/bin/env node
// PILOT-016: fit a 3-state general HMM to three-state data and rerun the unknown-delta mixture detector.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { calibrateThreshold } from '../stat-sentinel/detectors.mjs';
import { estimateThreeStatePoissonHmm, INIT3 } from './em3.mjs';
import { ALT_DELTAS, threeMixtureLogBF, maxLikelihoodRatioCusum, firstLikelihoodRatioCusumExceed } from './multi3.mjs';
import { buildThreeSeedSets, threeSeedSetsAreDisjoint, generateThreeCounts, THREE } from '../stat-sentinel-three-misspec/three-rng.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const EVIDENCE_DIR = join(HERE, 'evidence');
mkdirSync(EVIDENCE_DIR, { recursive: true });
const started = performance.now();
const CONFIG = Object.freeze({
  windows: 4320, windowSec: 600, changeIndex: 720, detectWithinWindows: 60,
  shiftDelta: 3, nFit: 200, nTrain: 1000, nTest: 2000, nShift: 500,
  targetFalseAlarmRate: 0.005, originalCapRate: 0.015, marginGoalRate: 0.01,
  em: Object.freeze({ init: INIT3, maxIter: 200, tol: 1e-9, patience: 2 }),
});
const seeds = buildThreeSeedSets(CONFIG);
const fourDisjoint = threeSeedSetsAreDisjoint(seeds);
assert.equal(fourDisjoint, true, 'three-state seed sets overlap');
const fitData = seeds.fit.map((seed) => generateThreeCounts(seed, { windows: CONFIG.windows }));
const fitStarted = performance.now();
const fit = estimateThreeStatePoissonHmm(fitData, {
  init: { ...INIT3 }, maxIter: CONFIG.em.maxIter, tol: CONFIG.em.tol, patience: CONFIG.em.patience,
});
const fitMs = performance.now() - fitStarted;
const estimatedModel = { lambdas: fit.lambdas, T: fit.T, altDeltas: ALT_DELTAS };

const maxStats = new Float64Array(CONFIG.nTrain);
for (let i = 0; i < seeds.train.length; i++) {
  const counts = generateThreeCounts(seeds.train[i], { windows: CONFIG.windows });
  const ell = threeMixtureLogBF(counts, estimatedModel);
  maxStats[i] = maxLikelihoodRatioCusum(ell);
}
const calibrated = calibrateThreshold(maxStats, CONFIG.targetFalseAlarmRate);
assert.equal(calibrated.allowed, 5);
const threshold = calibrated.threshold;

let falseAlarms = 0, total = 0, ellSum = 0;
for (const seed of seeds.test) {
  const counts = generateThreeCounts(seed, { windows: CONFIG.windows });
  const ell = threeMixtureLogBF(counts, estimatedModel);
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
  const counts = generateThreeCounts(seed, { windows: CONFIG.windows, shiftDelta: CONFIG.shiftDelta, changeIndex: CONFIG.changeIndex });
  const ell = threeMixtureLogBF(counts, estimatedModel);
  for (let t = CONFIG.changeIndex; t < ell.length; t++) { shift.postChangeEllSum += ell[t]; shift.postChangeEllCount++; }
  const idx = firstLikelihoodRatioCusumExceed(ell, threshold);
  if (idx >= 0 && idx < CONFIG.changeIndex) shift.falseAlarmsBeforeChange++;
  if (idx >= CONFIG.changeIndex) {
    shift.detectedEver++;
    const delay = idx - CONFIG.changeIndex;
    if (delay < CONFIG.detectWithinWindows) { shift.detectedWithin60++; shift.delaysWithin60.push(delay); }
  }
}
const postChangeMeanEll = shift.postChangeEllSum / shift.postChangeEllCount;
delete shift.postChangeEllSum;
delete shift.postChangeEllCount;
const elapsedMs = performance.now() - started;
const evidence = {
  pilot: 'PILOT-016-three-state-hmm-fix',
  generated_at_utc: new Date().toISOString(),
  runtime: { node: process.version, platform: process.platform, arch: process.arch, runtime_llm_calls: 0, runtime_external_dependencies: [] },
  config: CONFIG,
  trueThreeStateWorld: THREE,
  fit: { ...fit, fitMs },
  estimatedModel: { lambdas: fit.lambdas, T: fit.T, altDeltas: ALT_DELTAS },
  combination: 'H0 = fitted 3-state HMM; H1 delta in {1.5,3,4.5} adds delta to all fitted lambdas with same fitted T; equal-weight predictive probability mixture; no-reference CUSUM',
  dataSplit: { nFit: seeds.fit.length, nTrain: seeds.train.length, nTest: seeds.test.length, nShift: seeds.shift3.length, fourSeedSetsDisjoint: fourDisjoint, note: 'prefix subsets of PILOT-015 THREE_DOMAINS; adapted model-fix retest, not independent confirmation' },
  trainingCalibration: calibrated,
  diagnostics: { baselineEllCount: total, baselineMeanEll, shiftedPostChangeMeanEll: postChangeMeanEll },
  evaluation: { baseline: { n: CONFIG.nTest, falseAlarms, falseAlarmRate: falseAlarms / CONFIG.nTest }, shift },
  timing: { clock: 'node:perf_hooks performance.now', scope: 'three-state EM fit + threshold training + held-out normal + shifted evaluation, excluding I/O', fitMs, elapsedMs },
};
const evidenceText = JSON.stringify(evidence, null, 2) + '\n';
writeFileSync(join(EVIDENCE_DIR, 'three-hmm-evidence.json'), evidenceText, 'utf8');
writeFileSync(join(EVIDENCE_DIR, 'three-hmm-evidence.sha256'),
  createHash('sha256').update(evidenceText).digest('hex') + '  three-hmm-evidence.json\n', 'utf8');
console.log(JSON.stringify({
  seedsDisjoint: fourDisjoint,
  em: {
    lambdas: fit.lambdas, T: fit.T, stationary: fit.stationary, mean: fit.mean, variance: fit.variance,
    converged: fit.converged, iterations: fit.iterations, logLikStart: fit.logLikStart, logLikEnd: fit.logLikEnd, fitMs,
  },
  threshold,
  allowed: calibrated.allowed,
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
