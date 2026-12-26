#!/usr/bin/env node
// PILOT-020: effective-rate dose-response k=2/4/8 for the known-delta oracle CUSUM.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { calibrateThreshold } from '../stat-sentinel/detectors.mjs';
import { estimateThreeStatePoissonHmm, INIT3 } from '../stat-sentinel-three-hmm/em3.mjs';
import { buildThreeSeedSets, threeSeedSetsAreDisjoint } from '../stat-sentinel-three-misspec/three-rng.mjs';
import { generateScaledThreeCounts, RATE_WORLD } from './rate-rng.mjs';
import { singleKnownEvidence } from './single.mjs';
import { maxArray, firstAbove } from './restart.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const EVIDENCE_DIR = join(HERE, 'evidence');
mkdirSync(EVIDENCE_DIR, { recursive: true });
const started = performance.now();
const CONFIG = Object.freeze({
  windows: 4320, windowSec: 600, changeIndex: 720,
  shiftDeltaOriginalUnits: 3, kLevels: Object.freeze([2, 4, 8]), primaryK: 4,
  nFit: 200, nTrain: 1000, nTest: 2000, nShift: 500,
  targetFalseAlarmRate: 0.005, originalCapRate: 0.015, marginGoalRate: 0.01,
  horizons: Object.freeze([60, 120, 240]),
  em: Object.freeze({ maxIter: 200, tol: 1e-9, patience: 2 }),
});
const seeds = buildThreeSeedSets(CONFIG);
const seedsDisjoint = threeSeedSetsAreDisjoint(seeds);
assert.equal(seedsDisjoint, true, 'three-state seed sets overlap');

function median(values) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

const levels = [];
for (const k of CONFIG.kLevels) {
  const kStarted = performance.now();
  const fitData = seeds.fit.map((seed) => generateScaledThreeCounts(seed, { windows: CONFIG.windows, k }));
  let emittedSum = 0, emittedSumSq = 0, emittedCount = 0;
  for (const seq of fitData) {
    for (const x of seq) { emittedSum += x; emittedSumSq += x * x; emittedCount++; }
  }
  const init = {
    lambdas: INIT3.lambdas.map((x) => x * k),
    stay: INIT3.stay, off: INIT3.off,
  };
  const fitStarted = performance.now();
  const fit = estimateThreeStatePoissonHmm(fitData, {
    init, maxIter: CONFIG.em.maxIter, tol: CONFIG.em.tol, patience: CONFIG.em.patience,
  });
  const fitMs = performance.now() - fitStarted;
  const model = { lambdas: fit.lambdas, T: fit.T };
  const delta = CONFIG.shiftDeltaOriginalUnits * k;

  const trainMax = new Float64Array(CONFIG.nTrain);
  for (let i = 0; i < seeds.train.length; i++) {
    const counts = generateScaledThreeCounts(seeds.train[i], { windows: CONFIG.windows, k });
    trainMax[i] = maxArray(singleKnownEvidence(counts, model, delta).cusum);
  }
  const calibration = calibrateThreshold(trainMax, CONFIG.targetFalseAlarmRate);
  assert.equal(calibration.allowed, 5, `k=${k}: expected allowed 5`);

  let falseAlarms = 0, normalEllSum = 0, normalEllCount = 0;
  for (const seed of seeds.test) {
    const counts = generateScaledThreeCounts(seed, { windows: CONFIG.windows, k });
    const ev = singleKnownEvidence(counts, model, delta);
    if (firstAbove(ev.cusum, calibration.threshold) >= 0) falseAlarms++;
    for (let t = 0; t < ev.ell.length; t++) { normalEllSum += ev.ell[t]; normalEllCount++; }
  }

  const shift = {
    n: CONFIG.nShift, falseAlarmsBeforeChange: 0, detectedEver: 0,
    postChangeEllCount: 0, postChangeEllSum: 0, delaysEver: [],
  };
  const alerts = [];
  for (const seed of seeds.shift3) {
    const counts = generateScaledThreeCounts(seed, {
      windows: CONFIG.windows, k, shiftDelta: CONFIG.shiftDeltaOriginalUnits, changeIndex: CONFIG.changeIndex,
    });
    const ev = singleKnownEvidence(counts, model, delta);
    for (let t = CONFIG.changeIndex; t < ev.ell.length; t++) { shift.postChangeEllSum += ev.ell[t]; shift.postChangeEllCount++; }
    const idx = firstAbove(ev.cusum, calibration.threshold);
    alerts.push(idx);
    if (idx >= 0 && idx < CONFIG.changeIndex) shift.falseAlarmsBeforeChange++;
    if (idx >= CONFIG.changeIndex) {
      shift.detectedEver++;
      shift.delaysEver.push(idx - CONFIG.changeIndex);
    }
  }
  const horizons = {};
  for (const h of CONFIG.horizons) {
    const within = shift.delaysEver.filter((d) => d < h);
    horizons[String(h)] = {
      detected: within.length, rate: within.length / shift.n,
      medianDelayAmongDetected: median(within), delaysWithin: within,
    };
  }
  const meanEmitted = emittedSum / emittedCount;
  const varianceEmitted = emittedSumSq / emittedCount - meanEmitted * meanEmitted;
  levels.push({
    k, deltaOriginalUnits: CONFIG.shiftDeltaOriginalUnits, deltaUsed: delta,
    init,
    fit: { ...fit, fitMs, normalizedLambdas: fit.lambdas.map((x) => x / k) },
    generatorSanity: {
      nFitWindows: emittedCount, mean: meanEmitted, variance: varianceEmitted,
      targetMean: 6 * k, targetVariance: 6 * k + (32 / 3) * k * k,
    },
    calibration,
    baseline: {
      n: CONFIG.nTest, falseAlarms, falseAlarmRate: falseAlarms / CONFIG.nTest,
      meanEll: normalEllSum / normalEllCount, ellCount: normalEllCount,
    },
    shift: {
      n: shift.n,
      falseAlarmsBeforeChange: shift.falseAlarmsBeforeChange,
      detectedEver: shift.detectedEver, detectedEverRate: shift.detectedEver / shift.n,
      postChangeMeanEll: shift.postChangeEllSum / shift.postChangeEllCount,
      postChangeEllCount: shift.postChangeEllCount,
      medianDelayAmongEver: median(shift.delaysEver),
      delaysEver: shift.delaysEver, horizons, alerts,
    },
    timingMs: performance.now() - kStarted,
  });
}
const elapsedMs = performance.now() - started;
const evidence = {
  pilot: 'PILOT-020-effective-rate-dose-response',
  generated_at_utc: new Date().toISOString(),
  runtime: { node: process.version, platform: process.platform, arch: process.arch, runtime_llm_calls: 0, runtime_external_dependencies: [] },
  config: CONFIG, trueRateWorld: RATE_WORLD,
  dataSplit: {
    nFit: seeds.fit.length, nTrain: seeds.train.length, nTest: seeds.test.length, nShift: seeds.shift3.length,
    fourSeedSetsDisjoint: seedsDisjoint,
    note: 'same prefixes of PILOT-015 THREE_DOMAINS; new k-scaled observations and separate EM fits; not independent external confirmation',
  },
  statistic: 'known original-unit +3 oracle; per k H1 emission lambda_hat+3k; continuous H1 predictive LLR CUSUM',
  levels,
  timing: {
    clock: 'node:perf_hooks performance.now',
    scope: 'three k-specific EM fits + train calibration + held-out normal + shifted evaluation, excluding I/O',
    elapsedMs,
  },
};
const evidenceText = JSON.stringify(evidence, null, 2) + '\n';
const evidenceSha256 = createHash('sha256').update(evidenceText).digest('hex');
writeFileSync(join(EVIDENCE_DIR, 'rate-doseresponse-evidence.json'), evidenceText, 'utf8');
writeFileSync(join(EVIDENCE_DIR, 'rate-doseresponse-evidence.sha256'), evidenceSha256 + '  rate-doseresponse-evidence.json\n', 'utf8');

console.log(JSON.stringify({
  levels: levels.map((x) => ({
    k: x.k,
    fit: {
      lambdas: x.fit.lambdas, T: x.fit.T, converged: x.fit.converged, iterations: x.fit.iterations,
      fitMs: x.fit.fitMs, normalizedLambdas: x.fit.normalizedLambdas, generatorSanity: x.generatorSanity,
    },
    threshold: x.calibration.threshold,
    allowed: x.calibration.allowed,
    trainingFalseAlarms: x.calibration.trainFalseAlarms,
    baselineFalseAlarms: x.baseline.falseAlarms,
    baselineFalseAlarmRate: x.baseline.falseAlarmRate,
    meanNormalEll: x.baseline.meanEll,
    meanShiftedPostChangeEll: x.shift.postChangeMeanEll,
    falseAlarmsBeforeChange: x.shift.falseAlarmsBeforeChange,
    detectedEver: x.shift.detectedEver,
    horizons: Object.fromEntries(Object.entries(x.shift.horizons).map(([h, v]) => [h, {
      detected: v.detected, rate: v.rate, medianDelayAmongDetected: v.medianDelayAmongDetected,
    }])),
    timingMs: x.timingMs,
  })),
  elapsedMs, evidenceSha256,
}, null, 2));
