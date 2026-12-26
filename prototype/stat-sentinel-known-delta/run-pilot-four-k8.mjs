#!/usr/bin/env node
// PILOT-026: k=8, true 4-state HMM fitted with 3 states, near delta grid scaled to {16,20,28,32}.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { calibrateThreshold } from '../stat-sentinel/detectors.mjs';
import { maxLikelihoodRatioCusum, firstLikelihoodRatioCusumExceed } from '../stat-sentinel-dual-filter/dual-filter.mjs';
import { estimateThreeStatePoissonHmm, INIT3 } from '../stat-sentinel-three-hmm/em3.mjs';
import { mixSeed } from '../stat-sentinel/rng.mjs';
import { buildThreeSeedSets } from '../stat-sentinel-three-misspec/three-rng.mjs';
import { generateScaledFourCounts, FOUR_WORLD } from './four-rng.mjs';
import { pairedEvidence } from './evidence.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const EVIDENCE_DIR = join(HERE, 'evidence');
mkdirSync(EVIDENCE_DIR, { recursive: true });
const started = performance.now();
const CONFIG = Object.freeze({
  windows: 4320, windowSec: 600, changeIndex: 720, k: 8,
  nFit: 200, nTrain: 2000, nTest: 4000, nShift: 1000,
  targetFalseAlarmRate: 0.005, originalCapRate: 0.015, marginGoalRate: 0.01, stricterMarginRate: 0.0075,
  horizons: Object.freeze([60, 120, 240]),
  em: Object.freeze({ maxIter: 200, tol: 1e-9, patience: 2 }),
  domains: Object.freeze({ fit: 0x8f65e8d1, train: 0x8f65e8d2, test: 0x8f65e8d3, shift: 0x8f65e8d4 }),
  mixDeltas: Object.freeze([16, 20, 28, 32]), diagnosticDelta: 20, excludedTrueDelta: 24,
});
const sizes = { fit: CONFIG.nFit, train: CONFIG.nTrain, test: CONFIG.nTest, shift: CONFIG.nShift };
const seeds = Object.fromEntries(Object.entries(CONFIG.domains).map(([role, domain]) => [
  role, Array.from({ length: sizes[role] }, (_, i) => mixSeed(domain, i)),
]));
seeds.shift3 = seeds.shift;
const allNew = new Set([...seeds.fit, ...seeds.train, ...seeds.test, ...seeds.shift]);
const totalNew = CONFIG.nFit + CONFIG.nTrain + CONFIG.nTest + CONFIG.nShift;
assert.equal(allNew.size, totalNew, 'new P26 seeds overlap');
const old = buildThreeSeedSets({ nFit: 400, nTrain: 1500, nTest: 4000, nShift: 1000 });
const oldSet = new Set(Object.values(old).flat());
const priorDomains = [[0x4b21a4f1, 400], [0x4b21a4f2, 2000], [0x4b21a4f3, 4000], [0x4b21a4f4, 1000],
  [0x5c32b5a1, 400], [0x5c32b5a2, 2000], [0x5c32b5a3, 4000], [0x5c32b5a4, 1000],
  [0x6d43c6b1, 400], [0x6d43c6b2, 2000], [0x6d43c6b3, 4000], [0x6d43c6b4, 1000],
  [0x7e54d7c1, 200], [0x7e54d7c2, 2000], [0x7e54d7c3, 4000], [0x7e54d7c4, 1000]];
const priorSet = new Set(priorDomains.flatMap(([domain, n]) => Array.from({ length: n }, (_, i) => mixSeed(domain, i))));
let overlapOld = 0, overlapPrior = 0;
for (const x of allNew) {
  if (oldSet.has(x)) overlapOld++;
  if (priorSet.has(x)) overlapPrior++;
}
assert.equal(overlapOld, 0, 'P26 overlaps old THREE_DOMAINS');
assert.equal(overlapPrior, 0, 'P26 overlaps P21/P23/P24/P25 seeds');
assert.equal(CONFIG.mixDeltas.includes(CONFIG.excludedTrueDelta), false);

const fitData = seeds.fit.map((seed) => generateScaledFourCounts(seed, { windows: CONFIG.windows, k: CONFIG.k }));
let emittedSum = 0, emittedSumSq = 0, emittedCount = 0;
for (const seq of fitData) for (const x of seq) { emittedSum += x; emittedSumSq += x * x; emittedCount++; }
const init = { lambdas: INIT3.lambdas.map((x) => x * CONFIG.k), stay: INIT3.stay, off: INIT3.off };
const fitStarted = performance.now();
const fit = estimateThreeStatePoissonHmm(fitData, {
  init, maxIter: CONFIG.em.maxIter, tol: CONFIG.em.tol, patience: CONFIG.em.patience,
});
const fitMs = performance.now() - fitStarted;
const model = { lambdas: fit.lambdas, T: fit.T, mixDeltas: CONFIG.mixDeltas, knownDelta: CONFIG.diagnosticDelta };

const trainMax = new Float64Array(CONFIG.nTrain);
for (let i = 0; i < seeds.train.length; i++) {
  const counts = generateScaledFourCounts(seeds.train[i], { windows: CONFIG.windows, k: CONFIG.k });
  trainMax[i] = maxLikelihoodRatioCusum(pairedEvidence(counts, model).mixture);
}
const calibration = calibrateThreshold(trainMax, CONFIG.targetFalseAlarmRate);
assert.equal(calibration.allowed, 10);

let falseAlarms = 0, normalEllSum = 0, normalEllCount = 0;
for (const seed of seeds.test) {
  const counts = generateScaledFourCounts(seed, { windows: CONFIG.windows, k: CONFIG.k });
  const ell = pairedEvidence(counts, model).mixture;
  if (firstLikelihoodRatioCusumExceed(ell, calibration.threshold) >= 0) falseAlarms++;
  for (let t = 0; t < ell.length; t++) { normalEllSum += ell[t]; normalEllCount++; }
}
const shift = {
  n: CONFIG.nShift, falseAlarmsBeforeChange: 0, detectedEver: 0,
  postChangeEllCount: 0, postChangeEllSum: 0, delaysEver: [],
};
const alerts = [];
for (const seed of seeds.shift3) {
  const counts = generateScaledFourCounts(seed, {
    windows: CONFIG.windows, k: CONFIG.k, shiftDelta: 3, changeIndex: CONFIG.changeIndex,
  });
  const ell = pairedEvidence(counts, model).mixture;
  for (let t = CONFIG.changeIndex; t < ell.length; t++) { shift.postChangeEllSum += ell[t]; shift.postChangeEllCount++; }
  const idx = firstLikelihoodRatioCusumExceed(ell, calibration.threshold);
  alerts.push(idx);
  if (idx >= 0 && idx < CONFIG.changeIndex) shift.falseAlarmsBeforeChange++;
  if (idx >= CONFIG.changeIndex) { shift.detectedEver++; shift.delaysEver.push(idx - CONFIG.changeIndex); }
}
function median(values) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}
const horizons = {};
for (const h of CONFIG.horizons) {
  const within = shift.delaysEver.filter((d) => d < h);
  horizons[String(h)] = {
    detected: within.length, rate: within.length / shift.n,
    medianDelayAmongDetected: median(within), delaysWithin: within,
  };
}
const elapsedMs = performance.now() - started;
const meanEmitted = emittedSum / emittedCount;
const varianceEmitted = emittedSumSq / emittedCount - meanEmitted * meanEmitted;
const evidence = {
  pilot: 'PILOT-026-k8-four-state-misspec',
  generated_at_utc: new Date().toISOString(),
  runtime: { node: process.version, platform: process.platform, arch: process.arch, runtime_llm_calls: 0, runtime_external_dependencies: [] },
  config: CONFIG, trueFourStateWorld: FOUR_WORLD,
  dataSplit: {
    nFit: CONFIG.nFit, nTrain: CONFIG.nTrain, nTest: CONFIG.nTest, nShift: CONFIG.nShift,
    freshSeedDomainsDisjoint: allNew.size === totalNew, freshNewSeedCount: allNew.size,
    overlapWithOldThreeDomainsMaxPrefixes: overlapOld, overlapWithP21P23P24P25Seeds: overlapPrior,
    note: 'sixth fresh set; true 4-state k=8 fitted with 3 states, independent of P24/P25 but same researcher-selected family/grid principle',
  },
  generatorSanity: {
    nFitWindows: emittedCount, mean: meanEmitted, variance: varianceEmitted,
    trueTargetMean: 48, trueTargetVariance: 784,
  },
  misspecifiedFit: { ...fit, fitMs, normalizedLambdas: fit.lambdas.map((x) => x / CONFIG.k) },
  fittedModel: { lambdas: fit.lambdas, T: fit.T },
  arm: {
    name: 'true-4state-k8-fit-3state_near-misspecified-delta-equal-mixture',
    altDeltas: CONFIG.mixDeltas, excludedTrueDelta: CONFIG.excludedTrueDelta,
    calibration,
    baseline: {
      n: CONFIG.nTest, falseAlarms, falseAlarmRate: falseAlarms / CONFIG.nTest,
      meanEll: normalEllSum / normalEllCount, ellCount: normalEllCount,
    },
    shift: {
      n: shift.n, falseAlarmsBeforeChange: shift.falseAlarmsBeforeChange,
      detectedEver: shift.detectedEver, detectedEverRate: shift.detectedEver / shift.n,
      postChangeMeanEll: shift.postChangeEllSum / shift.postChangeEllCount,
      postChangeEllCount: shift.postChangeEllCount,
      medianDelayAmongEver: median(shift.delaysEver), delaysEver: shift.delaysEver, horizons,
    },
  },
  alerts,
  timing: {
    clock: 'node:perf_hooks performance.now',
    scope: 'sixth-domain true-4state k=8 3-state EM fit(200 streams) + train calibration + held-out normal + shifted evaluation, excluding I/O',
    fitMs, elapsedMs,
  },
};
const evidenceText = JSON.stringify(evidence, null, 2) + '\n';
const evidenceSha256 = createHash('sha256').update(evidenceText).digest('hex');
writeFileSync(join(EVIDENCE_DIR, 'four-k8-evidence.json'), evidenceText, 'utf8');
writeFileSync(join(EVIDENCE_DIR, 'four-k8-evidence.sha256'), evidenceSha256 + '  four-k8-evidence.json\n', 'utf8');
console.log(JSON.stringify({
  seeds: { unique: allNew.size, overlapOld, overlapPrior },
  fit: { converged: fit.converged, iterations: fit.iterations, fitMs, lambdas: fit.lambdas, mean: fit.mean, variance: fit.variance, stationary: fit.stationary },
  generatorSanity: evidence.generatorSanity,
  arm: {
    threshold: calibration.threshold, allowed: calibration.allowed, trainingFalseAlarms: calibration.trainFalseAlarms,
    baselineFalseAlarms: falseAlarms, baselineFalseAlarmRate: evidence.arm.baseline.falseAlarmRate,
    meanNormalEll: evidence.arm.baseline.meanEll, meanShiftedPostChangeEll: evidence.arm.shift.postChangeMeanEll,
    falseAlarmsBeforeChange: shift.falseAlarmsBeforeChange, detectedEver: shift.detectedEver,
    horizons: Object.fromEntries(Object.entries(horizons).map(([h, x]) => [h, { detected: x.detected, rate: x.rate, medianDelayAmongDetected: x.medianDelayAmongDetected }])),
  },
  elapsedMs, evidenceSha256,
}, null, 2));
