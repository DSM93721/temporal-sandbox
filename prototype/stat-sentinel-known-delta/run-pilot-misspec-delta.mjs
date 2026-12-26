#!/usr/bin/env node
// PILOT-022: at k=4 use an equal-weight delta grid {4,8,16,20} that excludes the true delta=12.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { calibrateThreshold } from '../stat-sentinel/detectors.mjs';
import { maxLikelihoodRatioCusum, firstLikelihoodRatioCusumExceed } from '../stat-sentinel-dual-filter/dual-filter.mjs';
import { mixSeed } from '../stat-sentinel/rng.mjs';
import { generateScaledThreeCounts } from './rate-rng.mjs';
import { pairedEvidence } from './evidence.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const EVIDENCE_DIR = join(HERE, 'evidence');
mkdirSync(EVIDENCE_DIR, { recursive: true });
const started = performance.now();
const CONFIG = Object.freeze({
  windows: 4320, windowSec: 600, changeIndex: 720, k: 4,
  nFit: 400, nTrain: 2000, nTest: 4000, nShift: 1000,
  targetFalseAlarmRate: 0.005, originalCapRate: 0.015, marginGoalRate: 0.01,
  horizons: Object.freeze([60, 120, 240]),
  domains: Object.freeze({ fit: 0x4b21a4f1, train: 0x4b21a4f2, test: 0x4b21a4f3, shift: 0x4b21a4f4 }),
  mixDeltas: Object.freeze([4, 8, 16, 20]), diagnosticDelta: 8, excludedTrueDelta: 12,
});
const p21Text = readFileSync(join(EVIDENCE_DIR, 'independent-rate-evidence.json'), 'utf8');
const p21ShaFile = readFileSync(join(EVIDENCE_DIR, 'independent-rate-evidence.sha256'), 'utf8').trim().split(/\s+/)[0];
assert.equal(createHash('sha256').update(p21Text).digest('hex'), p21ShaFile, 'P21 evidence digest mismatch');
assert.equal(p21ShaFile, '6eaf3c34cdb440df7bd50142aef9063c212a00ad586539c15c9bb0ec6c046d5c');
const p21 = JSON.parse(p21Text);
assert.equal(CONFIG.mixDeltas.includes(CONFIG.excludedTrueDelta), false);
const model = {
  ...p21.estimatedModel,
  mixDeltas: CONFIG.mixDeltas,
  knownDelta: CONFIG.diagnosticDelta,
};
const seeds = Object.fromEntries(Object.entries(CONFIG.domains).map(([role, domain]) => [
  role, Array.from({ length: role === 'shift' ? CONFIG.nShift : role === 'train' ? CONFIG.nTrain : role === 'test' ? CONFIG.nTest : CONFIG.nFit }, (_, i) => mixSeed(domain, i)),
]));
seeds.shift3 = seeds.shift;
assert.equal(new Set([...seeds.fit, ...seeds.train, ...seeds.test, ...seeds.shift]).size,
  CONFIG.nFit + CONFIG.nTrain + CONFIG.nTest + CONFIG.nShift);

const trainMax = { misspecified: new Float64Array(CONFIG.nTrain), diagDelta8: new Float64Array(CONFIG.nTrain) };
for (let i = 0; i < seeds.train.length; i++) {
  const counts = generateScaledThreeCounts(seeds.train[i], { windows: CONFIG.windows, k: CONFIG.k });
  const ev = pairedEvidence(counts, model);
  trainMax.misspecified[i] = maxLikelihoodRatioCusum(ev.mixture);
  trainMax.diagDelta8[i] = maxLikelihoodRatioCusum(ev.known);
}
const calibration = {};
for (const arm of ['misspecified', 'diagDelta8']) {
  calibration[arm] = calibrateThreshold(trainMax[arm], CONFIG.targetFalseAlarmRate);
  assert.equal(calibration[arm].allowed, 10);
}

const baseline = {};
for (const arm of ['misspecified', 'diagDelta8']) baseline[arm] = { n: CONFIG.nTest, falseAlarms: 0, ellCount: 0, ellSum: 0 };
for (const seed of seeds.test) {
  const counts = generateScaledThreeCounts(seed, { windows: CONFIG.windows, k: CONFIG.k });
  const ev = pairedEvidence(counts, model);
  for (const arm of ['misspecified', 'diagDelta8']) {
    const key = arm === 'misspecified' ? 'mixture' : 'known';
    const ell = ev[key], b = baseline[arm];
    if (firstLikelihoodRatioCusumExceed(ell, calibration[arm].threshold) >= 0) b.falseAlarms++;
    for (let t = 0; t < ell.length; t++) { b.ellSum += ell[t]; b.ellCount++; }
  }
}
for (const arm of ['misspecified', 'diagDelta8']) {
  const b = baseline[arm];
  baseline[arm] = {
    n: b.n, falseAlarms: b.falseAlarms, falseAlarmRate: b.falseAlarms / b.n,
    meanEll: b.ellSum / b.ellCount, ellCount: b.ellCount,
  };
}

function median(values) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}
const shift = {};
for (const arm of ['misspecified', 'diagDelta8']) {
  shift[arm] = { n: CONFIG.nShift, falseAlarmsBeforeChange: 0, detectedEver: 0, postChangeEllCount: 0, postChangeEllSum: 0, delaysEver: [] };
}
const alerts = [];
for (const seed of seeds.shift3) {
  const counts = generateScaledThreeCounts(seed, {
    windows: CONFIG.windows, k: CONFIG.k, shiftDelta: 3, changeIndex: CONFIG.changeIndex,
  });
  const ev = pairedEvidence(counts, model);
  const first = {};
  for (const arm of ['misspecified', 'diagDelta8']) {
    const key = arm === 'misspecified' ? 'mixture' : 'known';
    const ell = ev[key], s = shift[arm];
    for (let t = CONFIG.changeIndex; t < ell.length; t++) { s.postChangeEllSum += ell[t]; s.postChangeEllCount++; }
    const idx = firstLikelihoodRatioCusumExceed(ell, calibration[arm].threshold);
    first[arm] = idx;
    if (idx >= 0 && idx < CONFIG.changeIndex) s.falseAlarmsBeforeChange++;
    if (idx >= CONFIG.changeIndex) { s.detectedEver++; s.delaysEver.push(idx - CONFIG.changeIndex); }
  }
  alerts.push(first);
}
for (const arm of ['misspecified', 'diagDelta8']) {
  const s = shift[arm], horizons = {};
  for (const h of CONFIG.horizons) {
    const within = s.delaysEver.filter((d) => d < h);
    horizons[String(h)] = {
      detected: within.length, rate: within.length / s.n,
      medianDelayAmongDetected: median(within), delaysWithin: within,
    };
  }
  shift[arm] = {
    n: s.n, falseAlarmsBeforeChange: s.falseAlarmsBeforeChange,
    detectedEver: s.detectedEver, detectedEverRate: s.detectedEver / s.n,
    postChangeMeanEll: s.postChangeEllSum / s.postChangeEllCount,
    postChangeEllCount: s.postChangeEllCount,
    medianDelayAmongEver: median(s.delaysEver), delaysEver: s.delaysEver, horizons,
  };
}

// Compare the misspecified arm to the truth-in-grid P21 U arm on the same shift streams.
let paired = { both: 0, onlyMisspecified: 0, onlyTruthInGrid: 0, neither: 0 };
assert.equal(p21.alerts.length, CONFIG.nShift);
for (let i = 0; i < CONFIG.nShift; i++) {
  const m = alerts[i].misspecified, u = p21.alerts[i].mixture;
  const m60 = m >= CONFIG.changeIndex && m - CONFIG.changeIndex < 60;
  const u60 = u >= CONFIG.changeIndex && u - CONFIG.changeIndex < 60;
  if (m60 && u60) paired.both++;
  else if (m60) paired.onlyMisspecified++;
  else if (u60) paired.onlyTruthInGrid++;
  else paired.neither++;
}
const elapsedMs = performance.now() - started;
const evidence = {
  pilot: 'PILOT-022-misspecified-delta-grid',
  generated_at_utc: new Date().toISOString(),
  runtime: { node: process.version, platform: process.platform, arch: process.arch, runtime_llm_calls: 0, runtime_external_dependencies: [] },
  config: CONFIG,
  p21Reference: {
    evidenceSha256: p21ShaFile,
    estimatedModel: p21.estimatedModel,
    truthInGridArm: {
      altDeltas: p21.arms.mixture.altDeltas,
      calibration: p21.arms.mixture.calibration,
      baseline: p21.arms.mixture.baseline,
      shift: {
        n: p21.arms.mixture.shift.n,
        falseAlarmsBeforeChange: p21.arms.mixture.shift.falseAlarmsBeforeChange,
        detectedEver: p21.arms.mixture.shift.detectedEver,
        horizons: p21.arms.mixture.shift.horizons,
      },
    },
  },
  dataSplit: {
    nFit: CONFIG.nFit, nTrain: CONFIG.nTrain, nTest: CONFIG.nTest, nShift: CONFIG.nShift,
    reusedP21FreshDomains: true,
    note: 'same P21 streams/model; preregistered misspecified-delta-grid reanalysis, not independent replication',
  },
  model, misspecifiedArm: {
    name: 'M', altDeltas: CONFIG.mixDeltas, equalWeight: true,
    calibration: calibration.misspecified, baseline: baseline.misspecified, shift: shift.misspecified,
  },
  diagnosticDelta8: {
    name: 'D', altDeltas: [8], calibration: calibration.diagDelta8,
    baseline: baseline.diagDelta8, shift: shift.diagDelta8,
  },
  pairedShift60VsP21TruthInGrid: paired,
  alerts, timing: {
    clock: 'node:perf_hooks performance.now',
    scope: 'read frozen P21 fit + misspecified grid train calibration + held-out normal + shifted evaluation, excluding I/O',
    elapsedMs,
  },
};
const evidenceText = JSON.stringify(evidence, null, 2) + '\n';
const evidenceSha256 = createHash('sha256').update(evidenceText).digest('hex');
writeFileSync(join(EVIDENCE_DIR, 'misspecified-delta-evidence.json'), evidenceText, 'utf8');
writeFileSync(join(EVIDENCE_DIR, 'misspecified-delta-evidence.sha256'), evidenceSha256 + '  misspecified-delta-evidence.json\n', 'utf8');

const compact = (a) => ({
  threshold: a.calibration.threshold, allowed: a.calibration.allowed, trainingFalseAlarms: a.calibration.trainFalseAlarms,
  baselineN: a.baseline.n, baselineFalseAlarms: a.baseline.falseAlarms, baselineFalseAlarmRate: a.baseline.falseAlarmRate,
  meanNormalEll: a.baseline.meanEll, meanShiftedPostChangeEll: a.shift.postChangeMeanEll,
  falseAlarmsBeforeChange: a.shift.falseAlarmsBeforeChange, detectedEver: a.shift.detectedEver,
  horizons: Object.fromEntries(Object.entries(a.shift.horizons).map(([h, v]) => [h, {
    detected: v.detected, rate: v.rate, medianDelayAmongDetected: v.medianDelayAmongDetected,
  }])),
});
console.log(JSON.stringify({
  p21Sha: p21ShaFile, mixDeltas: CONFIG.mixDeltas,
  misspecified: compact(evidence.misspecifiedArm), diagnosticDelta8: compact(evidence.diagnosticDelta8),
  pairedShift60VsP21TruthInGrid: paired, elapsedMs, evidenceSha256,
}, null, 2));
