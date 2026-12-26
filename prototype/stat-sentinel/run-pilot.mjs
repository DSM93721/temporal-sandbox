#!/usr/bin/env node
// PILOT-002: calibrate three sentinels on training noise, evaluate on independent seeds.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { CONFIG, DETECTOR_NAMES } from './config.mjs';
import { DOMAINS, buildSeedSets, seedSetsAreDisjoint, generateCounts } from './rng.mjs';
import {
  maxSingle, maxRollingZ, maxCusum, calibrateThreshold, firstAlarmAll,
} from './detectors.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const EVIDENCE_DIR = join(HERE, 'evidence');
mkdirSync(EVIDENCE_DIR, { recursive: true });
const started = performance.now();

const seeds = buildSeedSets({
  nTrain: CONFIG.nTrain,
  nTest: CONFIG.nTest,
  nShift: CONFIG.nShift,
});
const disjoint = seedSetsAreDisjoint(seeds);
assert.equal(disjoint, true, 'seed domains overlap');

// Training pass: generate baseline streams once, estimate mu/sigma from all counts.
const totalWindows = CONFIG.nTrain * CONFIG.windows;
let sum = 0;
let sumSquares = 0;
const trainingCounts = [];
for (const seed of seeds.trainBaseline) {
  const counts = generateCounts(seed, { windows: CONFIG.windows, lambda0: CONFIG.lambda0 });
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
  const counts = trainingCounts[i];
  maxStats.single[i] = maxSingle(counts);
  maxStats.rolling[i] = maxRollingZ(counts, mu, sigma, CONFIG.rollingWindow);
  maxStats.cusum[i] = maxCusum(counts, mu, CONFIG.cusumReference);
}
const calibrated = {
  single: calibrateThreshold(maxStats.single, CONFIG.targetFalseAlarmRate),
  rolling: calibrateThreshold(maxStats.rolling, CONFIG.targetFalseAlarmRate),
  cusum: calibrateThreshold(maxStats.cusum, CONFIG.targetFalseAlarmRate),
};
const params = {
  mu,
  sigma,
  rollingWindow: CONFIG.rollingWindow,
  cusumReference: CONFIG.cusumReference,
  singleThreshold: calibrated.single.threshold,
  rollingThreshold: calibrated.rolling.threshold,
  cusumThreshold: calibrated.cusum.threshold,
};

// Independent held-out normal streams.
const baselineFalseAlarms = Object.fromEntries(DETECTOR_NAMES.map((d) => [d, 0]));
for (const seed of seeds.testBaseline) {
  const counts = generateCounts(seed, { windows: CONFIG.windows, lambda0: CONFIG.lambda0 });
  const alarms = firstAlarmAll(counts, params);
  for (const detector of DETECTOR_NAMES) {
    if (alarms[detector] >= 0) baselineFalseAlarms[detector]++;
  }
}

// Independent shifted streams. The change index and post-change lambda are hidden from detectors.
const shifts = {};
for (const lambda of CONFIG.shifts) {
  const shiftSeeds = seeds[`shift${lambda}`];
  assert.ok(shiftSeeds, `missing seed domain for lambda=${lambda}`);
  const report = {
    lambda,
    n: CONFIG.nShift,
    falseAlarmsBeforeChange: Object.fromEntries(DETECTOR_NAMES.map((d) => [d, 0])),
    detectedWithin60: Object.fromEntries(DETECTOR_NAMES.map((d) => [d, 0])),
    detectedEver: Object.fromEntries(DETECTOR_NAMES.map((d) => [d, 0])),
    delaysWithin60: Object.fromEntries(DETECTOR_NAMES.map((d) => [d, []])),
  };
  for (const seed of shiftSeeds) {
    const counts = generateCounts(seed, {
      windows: CONFIG.windows,
      lambda0: CONFIG.lambda0,
      shiftLambda: lambda,
      changeIndex: CONFIG.changeIndex,
    });
    const alarms = firstAlarmAll(counts, params);
    for (const detector of DETECTOR_NAMES) {
      const index = alarms[detector];
      if (index >= 0 && index < CONFIG.changeIndex) report.falseAlarmsBeforeChange[detector]++;
      if (index >= CONFIG.changeIndex) {
        report.detectedEver[detector]++;
        const delay = index - CONFIG.changeIndex;
        if (delay < CONFIG.detectWithinWindows) {
          report.detectedWithin60[detector]++;
          report.delaysWithin60[detector].push(delay);
        }
      }
    }
  }
  shifts[String(lambda)] = report;
}

const elapsedMs = performance.now() - started;

const evidence = {
  pilot: 'PILOT-002-stat-sentinel',
  generated_at_utc: new Date().toISOString(),
  runtime: {
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    runtime_llm_calls: 0,
    runtime_external_dependencies: [],
  },
  config: CONFIG,
  seeds: {
    scheme: 'mixSeed(domain, index); mulberry32(seed) -> Knuth Poisson',
    domains: DOMAINS,
    counts: {
      trainBaseline: seeds.trainBaseline.length,
      testBaseline: seeds.testBaseline.length,
      shift7: seeds.shift7.length,
      shift8: seeds.shift8.length,
      shift9: seeds.shift9.length,
    },
    setsDisjoint: disjoint,
    trainFirstSeeds: seeds.trainBaseline.slice(0, 3),
    testFirstSeeds: seeds.testBaseline.slice(0, 3),
  },
  training: {
    estimatedMu: mu,
    estimatedSigma: sigma,
    variance,
    thresholds: calibrated,
  },
  evaluation: {
    baseline: {
      n: CONFIG.nTest,
      falseAlarms: baselineFalseAlarms,
    },
    shifts,
  },
  timing: {
    clock: 'node:perf_hooks performance.now',
    scope: 'training generation/statistics + held-out baseline and shifted evaluation, excluding I/O',
    elapsedMs,
  },
};

const evidenceText = JSON.stringify(evidence, null, 2) + '\n';
writeFileSync(join(EVIDENCE_DIR, 'stat-sentinel-evidence.json'), evidenceText, 'utf8');
writeFileSync(
  join(EVIDENCE_DIR, 'stat-sentinel-evidence.sha256'),
  createHash('sha256').update(evidenceText).digest('hex') + '  stat-sentinel-evidence.json\n',
  'utf8',
);

function briefShift(report) {
  const out = { lambda: report.lambda, n: report.n };
  for (const d of DETECTOR_NAMES) {
    out[d] = {
      falseBefore: report.falseAlarmsBeforeChange[d],
      within60: report.detectedWithin60[d],
      ever: report.detectedEver[d],
      delaysWithin60Count: report.delaysWithin60[d].length,
    };
  }
  return out;
}

console.log(JSON.stringify({
  seedsDisjoint: disjoint,
  mu,
  sigma,
  thresholds: calibrated,
  baselineFalseAlarms,
  shifts: Object.values(shifts).map(briefShift),
  elapsedMs,
  evidenceSha256: createHash('sha256').update(evidenceText).digest('hex'),
}, null, 2));
