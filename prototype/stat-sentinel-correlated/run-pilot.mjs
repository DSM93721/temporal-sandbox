#!/usr/bin/env node
// PILOT-005: test i.i.d.-calibrated sentinels under bursty noise, then recalibrate on matched noise.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  maxSingle, maxRollingZ, maxCusum, calibrateThreshold, firstAlarmAll,
} from '../stat-sentinel/detectors.mjs';
import { generateCorrelatedCounts, buildCorrelatedSeedSets, seedSetsAreDisjoint } from './correlated-rng.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const EVIDENCE_DIR = join(HERE, 'evidence');
mkdirSync(EVIDENCE_DIR, { recursive: true });
const started = performance.now();

const CONFIG = Object.freeze({
  windows: 4320,
  windowSec: 600,
  changeIndex: 720,
  detectWithinWindows: 60,
  lambdaLow: 3,
  lambdaHigh: 9,
  stayProb: 0.95,
  shiftDelta: 3,
  rollingWindow: 30,
  cusumReference: 1.0,
  nTrain: 3000,
  nTest: 5000,
  nShift: 1000,
  targetFalseAlarmRate: 0.01,
});
const DETECTORS = ['single', 'rolling', 'cusum'];
// Frozen PILOT-002 i.i.d.-Poisson(6) training results; intentionally NOT re-fit to correlated noise.
const IID = Object.freeze({
  mu: 5.99892237654321,
  sigma: 2.4499094363129204,
  rollingWindow: 30,
  cusumReference: 1.0,
  singleThreshold: 20,
  rollingThreshold: 4.548301891300167,
  cusumThreshold: 35.036639197530896,
});

const seeds = buildCorrelatedSeedSets(CONFIG);
const disjoint = seedSetsAreDisjoint(seeds);
assert.equal(disjoint, true, 'correlated seed domains overlap');
const baseNormal = {
  windows: CONFIG.windows,
  lambdaLow: CONFIG.lambdaLow,
  lambdaHigh: CONFIG.lambdaHigh,
  stayProb: CONFIG.stayProb,
};

// Training only from correlated normal streams.
let sum = 0;
let sumSquares = 0;
const totalWindows = CONFIG.nTrain * CONFIG.windows;
const trainingCounts = [];
for (const seed of seeds.train) {
  const counts = generateCorrelatedCounts(seed, baseNormal);
  trainingCounts.push(counts);
  for (let t = 0; t < counts.length; t++) {
    sum += counts[t];
    sumSquares += counts[t] * counts[t];
  }
}
const mu = sum / totalWindows;
const variance = sumSquares / totalWindows - mu * mu;
const sigma = Math.sqrt(variance);
assert.ok(sigma > 0);
const maxStats = {
  single: new Float64Array(CONFIG.nTrain),
  rolling: new Float64Array(CONFIG.nTrain),
  cusum: new Float64Array(CONFIG.nTrain),
};
for (let i = 0; i < trainingCounts.length; i++) {
  const c = trainingCounts[i];
  maxStats.single[i] = maxSingle(c);
  maxStats.rolling[i] = maxRollingZ(c, mu, sigma, CONFIG.rollingWindow);
  maxStats.cusum[i] = maxCusum(c, mu, CONFIG.cusumReference);
}
const calibrated = {
  single: calibrateThreshold(maxStats.single, CONFIG.targetFalseAlarmRate),
  rolling: calibrateThreshold(maxStats.rolling, CONFIG.targetFalseAlarmRate),
  cusum: calibrateThreshold(maxStats.cusum, CONFIG.targetFalseAlarmRate),
};
const paramsCorr = {
  mu,
  sigma,
  rollingWindow: CONFIG.rollingWindow,
  cusumReference: CONFIG.cusumReference,
  singleThreshold: calibrated.single.threshold,
  rollingThreshold: calibrated.rolling.threshold,
  cusumThreshold: calibrated.cusum.threshold,
};

const baselineOld = Object.fromEntries(DETECTORS.map((d) => [d, 0]));
const baselineNew = Object.fromEntries(DETECTORS.map((d) => [d, 0]));
for (const seed of seeds.test) {
  const counts = generateCorrelatedCounts(seed, baseNormal);
  const oldAlarms = firstAlarmAll(counts, IID);
  const newAlarms = firstAlarmAll(counts, paramsCorr);
  for (const d of DETECTORS) {
    if (oldAlarms[d] >= 0) baselineOld[d]++;
    if (newAlarms[d] >= 0) baselineNew[d]++;
  }
}

const shift = {
  n: CONFIG.nShift,
  delta: CONFIG.shiftDelta,
  falseAlarmsBeforeChange: Object.fromEntries(DETECTORS.map((d) => [d, 0])),
  detectedWithin60: Object.fromEntries(DETECTORS.map((d) => [d, 0])),
  detectedEver: Object.fromEntries(DETECTORS.map((d) => [d, 0])),
  delaysWithin60: Object.fromEntries(DETECTORS.map((d) => [d, []])),
};
const shiftedOpts = { ...baseNormal, shiftDelta: CONFIG.shiftDelta, changeIndex: CONFIG.changeIndex };
for (const seed of seeds.shift3) {
  const counts = generateCorrelatedCounts(seed, shiftedOpts);
  const alarms = firstAlarmAll(counts, paramsCorr);
  for (const d of DETECTORS) {
    const idx = alarms[d];
    if (idx >= 0 && idx < CONFIG.changeIndex) shift.falseAlarmsBeforeChange[d]++;
    if (idx >= CONFIG.changeIndex) {
      shift.detectedEver[d]++;
      const delay = idx - CONFIG.changeIndex;
      if (delay < CONFIG.detectWithinWindows) {
        shift.detectedWithin60[d]++;
        shift.delaysWithin60[d].push(delay);
      }
    }
  }
}

const elapsedMs = performance.now() - started;
const evidence = {
  pilot: 'PILOT-005-correlated-noise',
  generated_at_utc: new Date().toISOString(),
  runtime: {
    node: process.version, platform: process.platform, arch: process.arch,
    runtime_llm_calls: 0, runtime_external_dependencies: [],
  },
  config: CONFIG,
  iidTransferParams: IID,
  seeds: {
    scheme: 'mix(domain,index) -> mulberry32 -> two-state Markov chain (p_stay=0.95) -> Knuth Poisson',
    counts: {
      train: seeds.train.length, test: seeds.test.length, shift3: seeds.shift3.length,
    },
    setsDisjoint: disjoint,
    firstSeeds: {
      train: seeds.train.slice(0, 3), test: seeds.test.slice(0, 3), shift3: seeds.shift3.slice(0, 3),
    },
  },
  correlatedTraining: {
    estimatedMu: mu, estimatedSigma: sigma, variance,
    thresholds: calibrated,
  },
  evaluation: {
    baseline: {
      n: CONFIG.nTest,
      oldIidThresholdsFalseAlarms: baselineOld,
      recalibratedFalseAlarms: baselineNew,
    },
    shift,
  },
  timing: {
    clock: 'node:perf_hooks performance.now',
    scope: 'training + held-out correlated normal + shifted evaluation, excluding I/O',
    elapsedMs,
  },
};
const evidenceText = JSON.stringify(evidence, null, 2) + '\n';
writeFileSync(join(EVIDENCE_DIR, 'correlated-sentinel-evidence.json'), evidenceText, 'utf8');
writeFileSync(join(EVIDENCE_DIR, 'correlated-sentinel-evidence.sha256'),
  createHash('sha256').update(evidenceText).digest('hex') + '  correlated-sentinel-evidence.json\n', 'utf8');

const brief = {
  seedsDisjoint: disjoint,
  mu, sigma, variance,
  thresholds: {
    single: calibrated.single.threshold,
    rolling: calibrated.rolling.threshold,
    cusum: calibrated.cusum.threshold,
    trainFalseAlarms: {
      single: calibrated.single.trainFalseAlarms,
      rolling: calibrated.rolling.trainFalseAlarms,
      cusum: calibrated.cusum.trainFalseAlarms,
    },
  },
  baselineN: CONFIG.nTest,
  baselineOldIidThresholdsFalseAlarms: baselineOld,
  baselineRecalibratedFalseAlarms: baselineNew,
  shiftN: shift.n,
  shift: {
    falseAlarmsBeforeChange: shift.falseAlarmsBeforeChange,
    detectedWithin60: shift.detectedWithin60,
    detectedEver: shift.detectedEver,
    delaysWithin60Count: Object.fromEntries(DETECTORS.map((d) => [d, shift.delaysWithin60[d].length])),
  },
  elapsedMs,
  evidenceSha256: createHash('sha256').update(evidenceText).digest('hex'),
};
console.log(JSON.stringify(brief, null, 2));
