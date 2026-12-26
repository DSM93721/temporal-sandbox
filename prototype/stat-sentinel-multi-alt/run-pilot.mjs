#!/usr/bin/env node
// PILOT-008: equal-weight H1 mixture over unknown shift magnitude; train normal threshold, evaluate +3 shift.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { calibrateThreshold } from '../stat-sentinel/detectors.mjs';
import { buildCorrelatedSeedSets, seedSetsAreDisjoint, generateCorrelatedCounts } from '../stat-sentinel-correlated/correlated-rng.mjs';
import {
  BASE, multiAlternativeLogBF, maxLikelihoodRatioCusum, firstLikelihoodRatioCusumExceed,
} from './multi-filter.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const EVIDENCE_DIR = join(HERE, 'evidence');
mkdirSync(EVIDENCE_DIR, { recursive: true });
const started = performance.now();
const CONFIG = Object.freeze({
  windows: 4320, windowSec: 600, changeIndex: 720, detectWithinWindows: 60,
  lambdaLow: 3, lambdaHigh: 9, stayProb: 0.95, shiftDelta: 3,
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
  const ell = multiAlternativeLogBF(counts, BASE);
  maxStats[i] = maxLikelihoodRatioCusum(ell);
}
const calibrated = calibrateThreshold(maxStats, CONFIG.targetFalseAlarmRate);
const threshold = calibrated.threshold;

let falseAlarms = 0;
let total = 0, ellSum = 0;
for (const seed of seeds.test) {
  const counts = generateCorrelatedCounts(seed, normalOpts);
  const ell = multiAlternativeLogBF(counts, BASE);
  if (firstLikelihoodRatioCusumExceed(ell, threshold) >= 0) falseAlarms++;
  for (let t = 0; t < ell.length; t++) { ellSum += ell[t]; total++; }
}
const baselineMeanEll = ellSum / total;

const shift = {
  n: CONFIG.nShift, delta: CONFIG.shiftDelta,
  falseAlarmsBeforeChange: 0, detectedWithin60: 0, detectedEver: 0, delaysWithin60: [],
  postChangeEllCount: 0, postChangeEllSum: 0,
};
const shiftedOpts = { ...normalOpts, shiftDelta: CONFIG.shiftDelta, changeIndex: CONFIG.changeIndex };
for (const seed of seeds.shift3) {
  const counts = generateCorrelatedCounts(seed, shiftedOpts);
  const ell = multiAlternativeLogBF(counts, BASE);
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
const evidence = {
  pilot: 'PILOT-008-unknown-delta',
  generated_at_utc: new Date().toISOString(),
  runtime: { node: process.version, platform: process.platform, arch: process.arch, runtime_llm_calls: 0, runtime_external_dependencies: [] },
  config: CONFIG,
  model: BASE,
  combination: 'equal-weight arithmetic mixture of H1 predictive likelihoods in probability space, equivalently logsumexp - log(M)',
  seeds: {
    domains: { train: 'CORR_DOMAINS.train', test: 'CORR_DOMAINS.test', shift3: 'CORR_DOMAINS.shift3' },
    counts: { train: seeds.train.length, test: seeds.test.length, shift3: seeds.shift3.length },
    setsDisjoint: disjoint,
  },
  trainingCalibration: calibrated,
  diagnostics: { baselineEllCount: total, baselineMeanEll, shiftedPostChangeMeanEll: postChangeMeanEll },
  evaluation: {
    baseline: { n: CONFIG.nTest, falseAlarms, falseAlarmRate: falseAlarms / CONFIG.nTest },
    shift,
  },
  timing: { clock: 'node:perf_hooks performance.now', scope: 'training + held-out normal + shifted evaluation, excluding I/O', elapsedMs },
};
const evidenceText = JSON.stringify(evidence, null, 2) + '\n';
writeFileSync(join(EVIDENCE_DIR, 'multi-alt-evidence.json'), evidenceText, 'utf8');
writeFileSync(join(EVIDENCE_DIR, 'multi-alt-evidence.sha256'),
  createHash('sha256').update(evidenceText).digest('hex') + '  multi-alt-evidence.json\n', 'utf8');
console.log(JSON.stringify({
  seedsDisjoint: disjoint,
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
