#!/usr/bin/env node
// PILOT-029B: budgeted detector replication with audited fresh domains (nTest reduced, same effect thresholds).
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { calibrateThreshold } from '../stat-sentinel/detectors.mjs';
import { maxLikelihoodRatioCusum, firstLikelihoodRatioCusumExceed } from '../stat-sentinel-dual-filter/dual-filter.mjs';
import { mixSeed } from '../stat-sentinel/rng.mjs';
import { generateScaledFourCounts, FOUR_WORLD } from '../stat-sentinel-known-delta/four-rng.mjs';
import { pairedEvidence } from './hmm-evidence.mjs';
import { auditCandidateDomains } from './audit-fresh-domains.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const EVIDENCE_DIR = join(HERE, 'evidence');
mkdirSync(EVIDENCE_DIR, { recursive: true });
const started = performance.now();

const SOURCE_PATH = join(EVIDENCE_DIR, 'four-model-selection-four-evidence.json');
const sourceText = readFileSync(SOURCE_PATH, 'utf8');
const sourceSha = createHash('sha256').update(sourceText).digest('hex');
const sourceSidecar = readFileSync(join(EVIDENCE_DIR, 'four-model-selection-four-evidence.sha256'), 'utf8').trim().split(/\s+/)[0];
assert.equal(sourceSha, sourceSidecar, 'stage-1 evidence sha mismatch');
const source = JSON.parse(sourceText);
assert.equal(source.config.truth, 'four');
assert.equal(source.decision.q1Truth4SelectRatePass, true, 'stage-1 true4 Q1 must pass');
const fitted4 = source.fits.k4;
assert.equal(fitted4.stateCount, 4);

const CONFIG = Object.freeze({
  windows: 4320, windowSec: 600, changeIndex: 720, k: 4,
  nTrain: 1500, nTest: 2000, nShift: 1000,
  targetFalseAlarmRate: 0.005,
  requiredBaselineFarMax: 0.01, requiredHorizon60Min: 0.80, requiredMedianDelayMax: 30,
  horizons: Object.freeze([60, 120, 240]),
  mixDeltas: Object.freeze([8, 10, 14, 16]), diagnosticDelta: 10, excludedTrueDelta: 12,
  domains: Object.freeze({ train: 0xd94c17d1, test: 0xd94c17d2, shift: 0xd94c17d4 }),
});
assert.equal(CONFIG.mixDeltas.includes(CONFIG.excludedTrueDelta), false);
const audit = auditCandidateDomains([
  { domain: CONFIG.domains.train, size: CONFIG.nTrain },
  { domain: CONFIG.domains.test, size: CONFIG.nTest },
  { domain: CONFIG.domains.shift, size: CONFIG.nShift },
]);
assert.equal(audit.overlap, 0, 'P29B seeds overlap prior wide source-domain superset');
assert.equal(audit.internalOverlap, 0, 'P29B seeds overlap each other');

const sizes = { train: CONFIG.nTrain, test: CONFIG.nTest, shift: CONFIG.nShift };
const seeds = Object.fromEntries(Object.entries(CONFIG.domains).map(([role, domain]) => [
  role, Array.from({ length: sizes[role] }, (_, i) => mixSeed(domain, i)),
]));
const model = {
  lambdas: fitted4.lambdas, T: fitted4.T,
  mixDeltas: CONFIG.mixDeltas, knownDelta: CONFIG.diagnosticDelta,
};
const trainMax = new Float64Array(CONFIG.nTrain);
const phaseMs = {};
let t0 = performance.now();
for (let i = 0; i < CONFIG.nTrain; i++) {
  const counts = generateScaledFourCounts(seeds.train[i], { windows: CONFIG.windows, k: CONFIG.k });
  trainMax[i] = maxLikelihoodRatioCusum(pairedEvidence(counts, model).mixture);
}
phaseMs.train = performance.now() - t0;
const calibration = calibrateThreshold(trainMax, CONFIG.targetFalseAlarmRate);
assert.equal(calibration.allowed, 7);

let falseAlarms = 0, normalEllSum = 0, normalEllCount = 0;
t0 = performance.now();
for (const seed of seeds.test) {
  const counts = generateScaledFourCounts(seed, { windows: CONFIG.windows, k: CONFIG.k });
  const ell = pairedEvidence(counts, model).mixture;
  if (firstLikelihoodRatioCusumExceed(ell, calibration.threshold) >= 0) falseAlarms++;
  for (let t = 0; t < ell.length; t++) { normalEllSum += ell[t]; normalEllCount++; }
}
phaseMs.normalTest = performance.now() - t0;

const shift = {
  n: CONFIG.nShift, falseAlarmsBeforeChange: 0, detectedEver: 0,
  postChangeEllCount: 0, postChangeEllSum: 0, delaysEver: [],
};
const alerts = [];
t0 = performance.now();
for (const seed of seeds.shift) {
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
phaseMs.shift = performance.now() - t0;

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
    medianDelayAmongDetected: median(within),
  };
}
const elapsedMs = performance.now() - started;
const baselineFar = falseAlarms / CONFIG.nTest;
const medianEver = median(shift.delaysEver);
const q3Pass = baselineFar <= CONFIG.requiredBaselineFarMax &&
  horizons['60'].rate >= CONFIG.requiredHorizon60Min &&
  medianEver !== null && medianEver <= CONFIG.requiredMedianDelayMax;
const evidence = {
  pilot: 'PILOT-029B-fresh-domain-budgeted-detector-replication',
  generated_at_utc: new Date().toISOString(),
  prereg: 'PILOT-029B-fresh-domain-detector-replication.md',
  config: CONFIG, fixedWorld: FOUR_WORLD,
  sourceModel: {
    evidencePath: 'evidence/four-model-selection-four-evidence.json', evidenceSha256: sourceSha,
    selectionRate4: source.selection.select4Rate,
    fitted4: { lambdas: fitted4.lambdas, T: fitted4.T },
    note: 'same stage-1 fitted 4-state model; no oracle or re-fit; new audited domains are disjoint',
  },
  domainAudit: audit,
  arm: {
    name: 'selected-fitted-4state_k4_tight-near-delta_equal-mixture_audited-fresh',
    altDeltas: CONFIG.mixDeltas, excludedTrueDelta: CONFIG.excludedTrueDelta,
    calibration,
    baseline: {
      n: CONFIG.nTest, falseAlarms, falseAlarmRate: baselineFar,
      meanEll: normalEllSum / normalEllCount, ellCount: normalEllCount,
    },
    shift: {
      n: shift.n, falseAlarmsBeforeChange: shift.falseAlarmsBeforeChange,
      detectedEver: shift.detectedEver, detectedEverRate: shift.detectedEver / shift.n,
      postChangeMeanEll: shift.postChangeEllSum / shift.postChangeEllCount,
      postChangeEllCount: shift.postChangeEllCount,
      medianDelayAmongEver: medianEver, horizons,
    },
  },
  alerts,
  delaysEver: shift.delaysEver,
  trainingMaxStats: Array.from(trainMax),
  decision: {
    q3DetectorPass: q3Pass,
    baselineFarPass: baselineFar <= CONFIG.requiredBaselineFarMax,
    horizon60Pass: horizons['60'].rate >= CONFIG.requiredHorizon60Min,
    medianDelayPass: medianEver !== null && medianEver <= CONFIG.requiredMedianDelayMax,
    withinBudget: elapsedMs <= 120000,
  },
  timing: {
    clock: 'node:perf_hooks performance.now',
    scope: 'stage-2 calibration/test/shift only; includes domain audit and generation, excludes final evidence I/O',
    ...phaseMs, elapsedMs,
  },
};
const text = JSON.stringify(evidence, null, 2) + '\n';
const sha = createHash('sha256').update(text).digest('hex');
writeFileSync(join(EVIDENCE_DIR, 'four-fresh-selected-detector-evidence.json'), text, 'utf8');
writeFileSync(join(EVIDENCE_DIR, 'four-fresh-selected-detector-evidence.sha256'), `${sha}  four-fresh-selected-detector-evidence.json\n`, 'utf8');
console.log(JSON.stringify({
  calibration: evidence.arm.calibration, baseline: evidence.arm.baseline,
  shift: { ...evidence.arm.shift, delaysEver: undefined },
  decision: evidence.decision, timing: evidence.timing, domainAudit: audit, evidenceSha256: sha,
}, null, 2));
