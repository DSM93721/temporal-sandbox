#!/usr/bin/env node
// PILOT-019: empirical per-stream false-alarm budget vs timely +3 detection frontier for the known-delta oracle.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { calibrateThreshold } from '../stat-sentinel/detectors.mjs';
import { estimateThreeStatePoissonHmm, INIT3 } from '../stat-sentinel-three-hmm/em3.mjs';
import { buildThreeSeedSets, threeSeedSetsAreDisjoint, generateThreeCounts, THREE } from '../stat-sentinel-three-misspec/three-rng.mjs';
import { knownDeltaCusums, maxArray, firstAbove } from './restart.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const EVIDENCE_DIR = join(HERE, 'evidence');
mkdirSync(EVIDENCE_DIR, { recursive: true });
const started = performance.now();
const CONFIG = Object.freeze({
  windows: 4320, windowSec: 600, changeIndex: 720,
  shiftDelta: 3, nFit: 200, nTrain: 1000, nTest: 2000, nShift: 500,
  falseAlarmLevels: Object.freeze([0.005, 0.01, 0.02, 0.05, 0.10, 0.20]),
  primaryLevel: 0.05,
  horizons: Object.freeze([60, 120, 240]),
  em: Object.freeze({ init: INIT3, maxIter: 200, tol: 1e-9, patience: 2 }),
});
const reference = JSON.parse(readFileSync(join(HERE, 'evidence/known-delta-evidence.json'), 'utf8'));
const seeds = buildThreeSeedSets(CONFIG);
const seedsDisjoint = threeSeedSetsAreDisjoint(seeds);
assert.equal(seedsDisjoint, true, 'three-state seed sets overlap');

const fitData = seeds.fit.map((seed) => generateThreeCounts(seed, { windows: CONFIG.windows }));
const fitStarted = performance.now();
const fit = estimateThreeStatePoissonHmm(fitData, {
  init: { ...INIT3 }, maxIter: CONFIG.em.maxIter, tol: CONFIG.em.tol, patience: CONFIG.em.patience,
});
const fitMs = performance.now() - fitStarted;
assert.equal(fit.converged, true, 'reference EM did not converge');
for (let i = 0; i < 3; i++) {
  assert.ok(Math.abs(fit.lambdas[i] - reference.fit.lambdas[i]) < 1e-12, `lambda drift at state ${i}`);
  for (let j = 0; j < 3; j++) assert.ok(Math.abs(fit.T[i][j] - reference.fit.T[i][j]) < 1e-12, `T drift at ${i},${j}`);
}
const model = { lambdas: fit.lambdas, T: fit.T };

const trainMax = new Float64Array(CONFIG.nTrain);
for (let i = 0; i < seeds.train.length; i++) {
  const counts = generateThreeCounts(seeds.train[i], { windows: CONFIG.windows });
  trainMax[i] = maxArray(knownDeltaCusums(counts, model).cusumContinuous);
}
const levels = CONFIG.falseAlarmLevels.map((nominal) => {
  const c = calibrateThreshold(trainMax, nominal);
  assert.equal(c.allowed, Math.floor(nominal * CONFIG.nTrain));
  return {
    nominal, allowed: c.allowed, threshold: c.threshold,
    trainFalseAlarms: c.trainFalseAlarms, trainFalseAlarmRate: c.trainFalseAlarmRate,
    baseline: { n: CONFIG.nTest, falseAlarms: 0 },
    shift: {
      n: CONFIG.nShift, falseAlarmsBeforeChange: 0, detectedEver: 0,
      delaysEver: [], horizons: {},
    },
  };
});
for (let i = 1; i < levels.length; i++) assert.ok(levels[i].threshold <= levels[i - 1].threshold, 'thresholds must be nonincreasing with alpha');

let normalEllSum = 0, normalEllCount = 0;
for (const seed of seeds.test) {
  const counts = generateThreeCounts(seed, { windows: CONFIG.windows });
  const ev = knownDeltaCusums(counts, model);
  for (const ell of ev.ellContinuous) { normalEllSum += ell; normalEllCount++; }
  for (const level of levels) {
    if (firstAbove(ev.cusumContinuous, level.threshold) >= 0) level.baseline.falseAlarms++;
  }
}
let shiftedEllSum = 0, shiftedEllCount = 0;
const alertsByLevel = levels.map(() => []);
for (const seed of seeds.shift3) {
  const counts = generateThreeCounts(seed, { windows: CONFIG.windows, shiftDelta: CONFIG.shiftDelta, changeIndex: CONFIG.changeIndex });
  const ev = knownDeltaCusums(counts, model);
  for (let t = CONFIG.changeIndex; t < ev.ellContinuous.length; t++) { shiftedEllSum += ev.ellContinuous[t]; shiftedEllCount++; }
  for (let k = 0; k < levels.length; k++) {
    const s = levels[k].shift;
    const idx = firstAbove(ev.cusumContinuous, levels[k].threshold);
    alertsByLevel[k].push(idx);
    if (idx >= 0 && idx < CONFIG.changeIndex) s.falseAlarmsBeforeChange++;
    if (idx >= CONFIG.changeIndex) {
      s.detectedEver++;
      s.delaysEver.push(idx - CONFIG.changeIndex);
    }
  }
}
function median(values) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}
for (const level of levels) {
  level.baseline.falseAlarmRate = level.baseline.falseAlarms / level.baseline.n;
  const s = level.shift;
  const horizons = {};
  for (const h of CONFIG.horizons) {
    const within = s.delaysEver.filter((d) => d < h);
    horizons[String(h)] = {
      detected: within.length, rate: within.length / s.n,
      medianDelayAmongDetected: median(within), delaysWithin: within,
    };
  }
  level.shift = {
    n: s.n,
    falseAlarmsBeforeChange: s.falseAlarmsBeforeChange,
    detectedEver: s.detectedEver, detectedEverRate: s.detectedEver / s.n,
    medianDelayAmongEver: median(s.delaysEver),
    delaysEver: s.delaysEver, horizons,
  };
}

const elapsedMs = performance.now() - started;
const level005 = levels.find((x) => x.nominal === 0.005);
assert.equal(level005.allowed, 5);
const evidence = {
  pilot: 'PILOT-019-false-alarm-frontier',
  generated_at_utc: new Date().toISOString(),
  runtime: { node: process.version, platform: process.platform, arch: process.arch, runtime_llm_calls: 0, runtime_external_dependencies: [] },
  config: CONFIG, trueThreeStateWorld: THREE,
  dataSplit: {
    nFit: seeds.fit.length, nTrain: seeds.train.length, nTest: seeds.test.length, nShift: seeds.shift3.length,
    fourSeedSetsDisjoint: seedsDisjoint,
    note: 'same prefixes of PILOT-015 THREE_DOMAINS as PILOT-016/017/018; preregistered sensitivity/reanalysis on the same streams, not independent confirmation',
  },
  fit: { ...fit, fitMs }, estimatedModel: model,
  statistic: 'PILOT-017 known-delta=3 continuous H1 predictive LL R CUSUM; one fixed fitted H0/H1, many calibrated thresholds',
  diagnostics: {
    meanNormalEll: normalEllSum / normalEllCount, normalEllCount,
    meanShiftedPostChangeEll: shiftedEllSum / shiftedEllCount, shiftedEllCount,
    reconstructionMatchesP17At005: {
      expectedThreshold: reference.arms.known.calibration.threshold,
      observedThreshold: level005.threshold,
      expectedBaselineFalseAlarms: reference.arms.known.baseline.falseAlarms,
      observedBaselineFalseAlarms: level005.baseline.falseAlarms,
      expectedShift60: reference.arms.known.shift.horizons['60'].detected,
      observedShift60: level005.shift.horizons['60'].detected,
    },
  },
  levels, alertsByLevel,
  timing: {
    clock: 'node:perf_hooks performance.now',
    scope: 'three-state EM fit + training maxima + held-out normal + shifted evaluation for all levels, excluding I/O',
    fitMs, elapsedMs,
  },
};
const evidenceText = JSON.stringify(evidence, null, 2) + '\n';
const evidenceSha256 = createHash('sha256').update(evidenceText).digest('hex');
writeFileSync(join(EVIDENCE_DIR, 'frontier-evidence.json'), evidenceText, 'utf8');
writeFileSync(join(EVIDENCE_DIR, 'frontier-evidence.sha256'), evidenceSha256 + '  frontier-evidence.json\n', 'utf8');

const compact = levels.map((x) => ({
  nominal: x.nominal, allowed: x.allowed, threshold: x.threshold,
  trainFalseAlarms: x.trainFalseAlarms,
  baselineFalseAlarms: x.baseline.falseAlarms, baselineFAR: x.baseline.falseAlarmRate,
  falseAlarmsBeforeChange: x.shift.falseAlarmsBeforeChange,
  detectedEver: x.shift.detectedEver,
  horizons: Object.fromEntries(Object.entries(x.shift.horizons).map(([h, v]) => [h, {
    detected: v.detected, rate: v.rate, medianDelayAmongDetected: v.medianDelayAmongDetected,
  }])),
}));
console.log(JSON.stringify({
  fit: { lambdas: fit.lambdas, converged: fit.converged, iterations: fit.iterations, fitMs },
  diagnostics: evidence.diagnostics,
  levels: compact,
  elapsedMs, evidenceSha256,
}, null, 2));
