#!/usr/bin/env node
// PILOT-006: calibrate HMM-innovation CUSUM on correlated normal noise; evaluate held-out FAR and shift detection.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { calibrateThreshold } from '../stat-sentinel/detectors.mjs';
import { buildCorrelatedSeedSets, seedSetsAreDisjoint, generateCorrelatedCounts } from '../stat-sentinel-correlated/correlated-rng.mjs';
import { HMM, hmmInnovations, maxStandardizedCusum, firstStandardizedCusumExceed } from './innovation.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const EVIDENCE_DIR = join(HERE, 'evidence');
mkdirSync(EVIDENCE_DIR, { recursive: true });
const started = performance.now();
const CONFIG = Object.freeze({
  windows: 4320, windowSec: 600, changeIndex: 720, detectWithinWindows: 60,
  lambdaLow: 3, lambdaHigh: 9, stayProb: 0.95, shiftDelta: 3,
  cusumReference: HMM.cusumReference,
  nTrain: 3000, nTest: 5000, nShift: 1000, targetFalseAlarmRate: 0.01,
});
const seeds = buildCorrelatedSeedSets(CONFIG);
const disjoint = seedSetsAreDisjoint(seeds);
assert.equal(disjoint, true);
const normalOpts = {
  windows: CONFIG.windows, lambdaLow: CONFIG.lambdaLow,
  lambdaHigh: CONFIG.lambdaHigh, stayProb: CONFIG.stayProb,
};

const maxStats = new Float64Array(CONFIG.nTrain);
for (let i = 0; i < seeds.train.length; i++) {
  const counts = generateCorrelatedCounts(seeds.train[i], normalOpts);
  const z = hmmInnovations(counts);
  maxStats[i] = maxStandardizedCusum(z, CONFIG.cusumReference);
}
const calibrated = calibrateThreshold(maxStats, CONFIG.targetFalseAlarmRate);
const threshold = calibrated.threshold;

let falseAlarms = 0;
let total = 0, sum = 0, sumSq = 0, lagSum = 0, pairCount = 0;
for (const seed of seeds.test) {
  const counts = generateCorrelatedCounts(seed, normalOpts);
  const z = hmmInnovations(counts);
  if (firstStandardizedCusumExceed(z, threshold, CONFIG.cusumReference) >= 0) falseAlarms++;
  for (let t = 0; t < z.length; t++) {
    const v = z[t];
    sum += v; sumSq += v * v; total++;
    if (t > 0) { lagSum += v * z[t - 1]; pairCount++; }
  }
}
const residualMean = sum / total;
const residualVariance = sumSq / total - residualMean * residualMean;
const residualSd = Math.sqrt(residualVariance);
const residualAutocorr1 = (lagSum / pairCount - residualMean * residualMean) / residualVariance;

const shift = {
  n: CONFIG.nShift, delta: CONFIG.shiftDelta, threshold,
  falseAlarmsBeforeChange: 0, detectedWithin60: 0, detectedEver: 0, delaysWithin60: [],
};
const shiftedOpts = { ...normalOpts, shiftDelta: CONFIG.shiftDelta, changeIndex: CONFIG.changeIndex };
for (const seed of seeds.shift3) {
  const counts = generateCorrelatedCounts(seed, shiftedOpts);
  const z = hmmInnovations(counts);
  const idx = firstStandardizedCusumExceed(z, threshold, CONFIG.cusumReference);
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
const elapsedMs = performance.now() - started;
const evidence = {
  pilot: 'PILOT-006-innovation-whitening',
  generated_at_utc: new Date().toISOString(),
  runtime: { node: process.version, platform: process.platform, arch: process.arch, runtime_llm_calls: 0, runtime_external_dependencies: [] },
  config: CONFIG,
  hmm: HMM,
  seeds: {
    domains: { train: 'CORR_DOMAINS.train', test: 'CORR_DOMAINS.test', shift3: 'CORR_DOMAINS.shift3' },
    counts: { train: seeds.train.length, test: seeds.test.length, shift3: seeds.shift3.length },
    setsDisjoint: disjoint,
  },
  trainingCalibration: calibrated,
  heldoutResidualDiagnostics: {
    residualCount: total, mean: residualMean, variance: residualVariance, sd: residualSd,
    lag1Autocorr: residualAutocorr1,
  },
  evaluation: {
    baseline: { n: CONFIG.nTest, falseAlarms, falseAlarmRate: falseAlarms / CONFIG.nTest },
    shift,
  },
  timing: { clock: 'node:perf_hooks performance.now', scope: 'training + held-out normal + shifted evaluation, excluding I/O', elapsedMs },
};
const evidenceText = JSON.stringify(evidence, null, 2) + '\n';
writeFileSync(join(EVIDENCE_DIR, 'innovation-evidence.json'), evidenceText, 'utf8');
writeFileSync(join(EVIDENCE_DIR, 'innovation-evidence.sha256'),
  createHash('sha256').update(evidenceText).digest('hex') + '  innovation-evidence.json\n', 'utf8');

console.log(JSON.stringify({
  seedsDisjoint: disjoint,
  threshold,
  trainingFalseAlarms: calibrated.trainFalseAlarms,
  heldoutResidualDiagnostics: evidence.heldoutResidualDiagnostics,
  baselineN: CONFIG.nTest,
  baselineFalseAlarms: falseAlarms,
  shift: {
    n: shift.n, falseAlarmsBeforeChange: shift.falseAlarmsBeforeChange,
    detectedWithin60: shift.detectedWithin60, detectedEver: shift.detectedEver,
    delaysCount: shift.delaysWithin60.length,
  },
  elapsedMs,
  evidenceSha256: createHash('sha256').update(evidenceText).digest('hex'),
}, null, 2));
