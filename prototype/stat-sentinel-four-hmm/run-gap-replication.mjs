#!/usr/bin/env node
// PILOT-033: preregistered two-domain replication of the P31B state-gap single-delta detector.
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
import { forwardPredictiveLogLik, logFactorials } from './generic-em.mjs';
import { auditCandidateDomains } from './audit-fresh-domains.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const EVIDENCE_DIR = join(HERE, 'evidence');
mkdirSync(EVIDENCE_DIR, { recursive: true });
const rep = process.argv[2];
const REPLICATIONS = Object.freeze({
  A: Object.freeze({ train: 0xf26e39a1, test: 0xf26e39a2, shift: 0xf26e39a5 }),
  B: Object.freeze({ train: 0xf26e39a6, test: 0xf26e39a7, shift: 0xf26e39a8 }),
});
if (!Object.hasOwn(REPLICATIONS, rep ?? '')) throw new Error('usage: node run-gap-replication.mjs A|B');
const started = performance.now();
const STAGE1_PATH = join(EVIDENCE_DIR, 'four-model-selection-four-evidence.json');
const stage1Text = readFileSync(STAGE1_PATH, 'utf8');
const stage1Sha = createHash('sha256').update(stage1Text).digest('hex');
const stage1Sidecar = readFileSync(join(EVIDENCE_DIR, 'four-model-selection-four-evidence.sha256'), 'utf8').trim().split(/\s+/)[0];
assert.equal(stage1Sha, stage1Sidecar);
const stage1 = JSON.parse(stage1Text);
assert.equal(stage1.decision.q1Truth4SelectRatePass, true);
const fitted4 = stage1.fits.k4;
assert.equal(fitted4.stateCount, 4);
const gaps = fitted4.lambdas.slice(1).map((x, i) => x - fitted4.lambdas[i]);
const sortedGaps = [...gaps].sort((a, b) => a - b);
const deltaStar = sortedGaps[Math.floor(sortedGaps.length / 2)];
assert.ok(Math.abs(deltaStar - 12.007490547457477) < 1e-12);

const CONFIG = Object.freeze({
  windows: 4320, windowSec: 600, changeIndex: 720, k: 4,
  nTrain: 1500, nTest: 2000, nShift: 1000,
  targetFalseAlarmRate: 0.005,
  requiredBaselineFarMax: 0.01, requiredHorizon60Min: 0.80, requiredMedianDelayMax: 30,
  horizons: Object.freeze([60, 120, 240]), replication: rep, domains: REPLICATIONS[rep],
});
const audit = auditCandidateDomains([
  { domain: CONFIG.domains.train, size: CONFIG.nTrain },
  { domain: CONFIG.domains.test, size: CONFIG.nTest },
  { domain: CONFIG.domains.shift, size: CONFIG.nShift },
]);
assert.equal(audit.overlap, 0, 'P33 seeds overlap prior wide source-domain superset');
assert.equal(audit.internalOverlap, 0, 'P33 candidate domains internally overlap');
const sizes = { train: CONFIG.nTrain, test: CONFIG.nTest, shift: CONFIG.nShift };
const seeds = Object.fromEntries(Object.entries(CONFIG.domains).map(([role, domain]) => [
  role, Array.from({ length: sizes[role] }, (_, i) => mixSeed(domain, i)),
]));
const lambdas0 = fitted4.lambdas, T = fitted4.T;
const lambdas1 = lambdas0.map((x) => x + deltaStar);

function singleEll(counts) {
  let max = 0;
  for (const x of counts) if (x > max) max = x;
  const lf = logFactorials(max);
  const l0 = forwardPredictiveLogLik(counts, lambdas0, T, lf);
  const l1 = forwardPredictiveLogLik(counts, lambdas1, T, lf);
  const ell = new Float64Array(counts.length);
  for (let t = 0; t < counts.length; t++) ell[t] = l1[t] - l0[t];
  return ell;
}

const trainMax = new Float64Array(CONFIG.nTrain);
const phaseMs = {};
let t0 = performance.now();
for (let i = 0; i < CONFIG.nTrain; i++) {
  const counts = generateScaledFourCounts(seeds.train[i], { windows: CONFIG.windows, k: CONFIG.k });
  trainMax[i] = maxLikelihoodRatioCusum(singleEll(counts));
}
phaseMs.train = performance.now() - t0;
const calibration = calibrateThreshold(trainMax, CONFIG.targetFalseAlarmRate);
assert.equal(calibration.allowed, 7);

let falseAlarms = 0, normalEllSum = 0, normalEllCount = 0;
t0 = performance.now();
for (const seed of seeds.test) {
  const counts = generateScaledFourCounts(seed, { windows: CONFIG.windows, k: CONFIG.k });
  const ell = singleEll(counts);
  if (firstLikelihoodRatioCusumExceed(ell, calibration.threshold) >= 0) falseAlarms++;
  for (let t = 0; t < ell.length; t++) { normalEllSum += ell[t]; normalEllCount++; }
}
phaseMs.normalTest = performance.now() - t0;

const shift = { n: CONFIG.nShift, falseAlarmsBeforeChange: 0, detectedEver: 0,
  postChangeEllCount: 0, postChangeEllSum: 0, delaysEver: [] };
const alerts = [];
t0 = performance.now();
for (const seed of seeds.shift) {
  const counts = generateScaledFourCounts(seed, { windows: CONFIG.windows, k: CONFIG.k, shiftDelta: 3, changeIndex: CONFIG.changeIndex });
  const ell = singleEll(counts);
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
  horizons[String(h)] = { detected: within.length, rate: within.length / shift.n, medianDelayAmongDetected: median(within) };
}
const elapsedMs = performance.now() - started;
const baselineFar = falseAlarms / CONFIG.nTest;
const medianEver = median(shift.delaysEver);
const q1Pass = baselineFar <= CONFIG.requiredBaselineFarMax && horizons['60'].rate >= CONFIG.requiredHorizon60Min && medianEver !== null && medianEver <= CONFIG.requiredMedianDelayMax;
const evidence = {
  pilot: 'PILOT-033-state-gap-two-domain-replication',
  generated_at_utc: new Date().toISOString(),
  prereg: 'PILOT-033-state-gap-two-domain-replication.md',
  config: CONFIG, fixedWorld: FOUR_WORLD,
  sourceModel: { path: 'evidence/four-model-selection-four-evidence.json', sha256: stage1Sha,
    fitted4: { lambdas: lambdas0, T }, stateGaps: gaps, sortedStateGaps: sortedGaps,
    deltaRule: 'median adjacent fitted-state gap', deltaStar,
    note: 'same P29 stage1 fitted 4-state model; no oracle, no refit, new preregistered replicate domains' },
  domainAudit: audit,
  arm: {
    name: 'single-data-derived-state-gap_alt_replication-' + rep,
    altDelta: deltaStar, calibration,
    baseline: { n: CONFIG.nTest, falseAlarms, falseAlarmRate: baselineFar,
      meanEll: normalEllSum / normalEllCount, ellCount: normalEllCount },
    shift: { n: shift.n, falseAlarmsBeforeChange: shift.falseAlarmsBeforeChange,
      detectedEver: shift.detectedEver, detectedEverRate: shift.detectedEver / shift.n,
      postChangeMeanEll: shift.postChangeEllSum / shift.postChangeEllCount,
      medianDelayAmongEver: medianEver, horizons },
  },
  alerts, delaysEver: shift.delaysEver, trainingMaxStats: Array.from(trainMax),
  decision: {
    q1Pass, baselineFarPass: baselineFar <= CONFIG.requiredBaselineFarMax,
    horizon60Pass: horizons['60'].rate >= CONFIG.requiredHorizon60Min,
    medianDelayPass: medianEver !== null && medianEver <= CONFIG.requiredMedianDelayMax,
    withinBudget: elapsedMs <= 120000,
  },
  timing: { clock: 'node:perf_hooks performance.now',
    scope: 'domain audit + generation + train calibration + test + shift; excludes final evidence I/O',
    ...phaseMs, elapsedMs },
};
const text = JSON.stringify(evidence, null, 2) + '\n';
const sha = createHash('sha256').update(text).digest('hex');
const stem = `p33-replication-${rep}`;
writeFileSync(join(EVIDENCE_DIR, `${stem}-evidence.json`), text, 'utf8');
writeFileSync(join(EVIDENCE_DIR, `${stem}-evidence.sha256`), `${sha}  ${stem}-evidence.json\n`, 'utf8');
console.log(JSON.stringify({ replication: rep, config: CONFIG, calibration, baseline: evidence.arm.baseline,
  shift: evidence.arm.shift, decision: evidence.decision, timing: evidence.timing, domainAudit: audit, evidenceSha256: sha }, null, 2));
