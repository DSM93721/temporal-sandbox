#!/usr/bin/env node
// PILOT-034: refit 3/4-state HMMs in alternative true-4state worlds and test the state-gap rule.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { calibrateThreshold } from '../stat-sentinel/detectors.mjs';
import { maxLikelihoodRatioCusum, firstLikelihoodRatioCusumExceed } from '../stat-sentinel-dual-filter/dual-filter.mjs';
import { mixSeed } from '../stat-sentinel/rng.mjs';
import { estimatePoissonHmm, quantileInit, forwardPredictiveLogLik, logFactorials } from './generic-em.mjs';
import { streamLogLik } from './hmm-evidence.mjs';
import { auditCandidateDomains } from './audit-fresh-domains.mjs';
import { P34_WORLDS, generateP34Counts } from './world-rng.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const EVIDENCE_DIR = join(HERE, 'evidence');
mkdirSync(EVIDENCE_DIR, { recursive: true });
const worldId = process.argv[2];
if (!Object.hasOwn(P34_WORLDS, worldId ?? '')) throw new Error('usage: node run-world-generalization.mjs G1|G2');
const started = performance.now();

const CONFIG = Object.freeze({
  windows: 4320, windowSec: 600, changeIndex: 720, k: 4,
  nFit: 100, nSelectTest: 2000, nTrain: 1500, nTest: 2000, nShift: 1000,
  candidateStates: Object.freeze([3, 4]), bicPenalty: (7 / 2) * Math.log(4320),
  selectionMin4Rate: 0.95, targetFalseAlarmRate: 0.005,
  requiredBaselineFarMax: 0.01, requiredHorizon60Min: 0.80, requiredMedianDelayMax: 30,
  horizons: Object.freeze([60, 120, 240]), em: Object.freeze({ maxIter: 160, tol: 1e-7, patience: 2 }),
  world: worldId,
  domains: worldId === 'G1'
    ? Object.freeze({ fit: 0x90000004, selectTest: 0x90000007, train: 0x9000000c, test: 0x9000000f, shift: 0x90000019 })
    : Object.freeze({ fit: 0x9000001c, selectTest: 0x9000001f, train: 0x90000035, test: 0x90000036, shift: 0x90000038 }),
});
const sizes = Object.fromEntries(Object.keys(CONFIG.domains).map((k) => [k, CONFIG[`n${k[0].toUpperCase()}${k.slice(1)}`]]));
const audit = auditCandidateDomains(Object.entries(CONFIG.domains).map(([role, domain]) => ({ domain, size: sizes[role] })));
assert.equal(audit.overlap, 0, 'P34 domains overlap prior wide seed superset');
assert.equal(audit.internalOverlap, 0, 'P34 domains internally overlap');
const seeds = Object.fromEntries(Object.entries(CONFIG.domains).map(([role, domain]) => [
  role, Array.from({ length: sizes[role] }, (_, i) => mixSeed(domain, i)),
]));
const phaseMs = {};

const fitData = seeds.fit.map((seed) => generateP34Counts(worldId, seed, { windows: CONFIG.windows, k: CONFIG.k }));
let t0 = performance.now();
const fits = {};
for (const K of CONFIG.candidateStates) {
  const init = quantileInit(fitData, K);
  fits[`k${K}`] = estimatePoissonHmm(fitData, { init, maxIter: CONFIG.em.maxIter, tol: CONFIG.em.tol, patience: CONFIG.em.patience });
}
phaseMs.fit = performance.now() - t0;
const fitValid = (fit) => fit.lambdas.length > 0 && fit.lambdas.every((x) => Number.isFinite(x) && x > 0) &&
  fit.T.every((row) => row.every((x) => Number.isFinite(x) && x >= 0) && Math.abs(row.reduce((a, b) => a + b, 0) - 1) < 1e-8) &&
  Number.isFinite(fit.totalLogLik);

let select4Count = 0;
const selectDeltas = [];
t0 = performance.now();
for (const seed of seeds.selectTest) {
  const counts = generateP34Counts(worldId, seed, { windows: CONFIG.windows, k: CONFIG.k });
  const ll3 = streamLogLik(counts, fits.k3.lambdas, fits.k3.T);
  const ll4 = streamLogLik(counts, fits.k4.lambdas, fits.k4.T);
  const d = ll4 - ll3;
  selectDeltas.push(d);
  if (d > CONFIG.bicPenalty) select4Count++;
}
phaseMs.selectionEval = performance.now() - t0;
const selectionRate4 = select4Count / CONFIG.nSelectTest;
const q0Pass = fitValid(fits.k3) && fitValid(fits.k4) && selectionRate4 >= CONFIG.selectionMin4Rate;

let detector = null;
if (q0Pass) {
  const gaps = fits.k4.lambdas.slice(1).map((x, i) => x - fits.k4.lambdas[i]);
  const sortedGaps = [...gaps].sort((a, b) => a - b);
  const deltaStar = sortedGaps[Math.floor(sortedGaps.length / 2)];
  const lambdas0 = fits.k4.lambdas, T = fits.k4.T;
  const lambdas1 = lambdas0.map((x) => x + deltaStar);
  const singleEll = (counts) => {
    let max = 0;
    for (const x of counts) if (x > max) max = x;
    const lf = logFactorials(max);
    const l0 = forwardPredictiveLogLik(counts, lambdas0, T, lf);
    const l1 = forwardPredictiveLogLik(counts, lambdas1, T, lf);
    const ell = new Float64Array(counts.length);
    for (let t = 0; t < counts.length; t++) ell[t] = l1[t] - l0[t];
    return ell;
  };
  const trainMax = new Float64Array(CONFIG.nTrain);
  t0 = performance.now();
  for (let i = 0; i < CONFIG.nTrain; i++) {
    const counts = generateP34Counts(worldId, seeds.train[i], { windows: CONFIG.windows, k: CONFIG.k });
    trainMax[i] = maxLikelihoodRatioCusum(singleEll(counts));
  }
  phaseMs.train = performance.now() - t0;
  const calibration = calibrateThreshold(trainMax, CONFIG.targetFalseAlarmRate);
  assert.equal(calibration.allowed, 7);
  let falseAlarms = 0, normalEllSum = 0, normalEllCount = 0;
  t0 = performance.now();
  for (const seed of seeds.test) {
    const counts = generateP34Counts(worldId, seed, { windows: CONFIG.windows, k: CONFIG.k });
    const ell = singleEll(counts);
    if (firstLikelihoodRatioCusumExceed(ell, calibration.threshold) >= 0) falseAlarms++;
    for (let t = 0; t < ell.length; t++) { normalEllSum += ell[t]; normalEllCount++; }
  }
  phaseMs.normalTest = performance.now() - t0;
  const shift = { n: CONFIG.nShift, falseAlarmsBeforeChange: 0, detectedEver: 0, postChangeEllSum: 0, postChangeEllCount: 0, delaysEver: [] };
  const alerts = [];
  t0 = performance.now();
  for (const seed of seeds.shift) {
    const counts = generateP34Counts(worldId, seed, { windows: CONFIG.windows, k: CONFIG.k, shiftDelta: 3, changeIndex: CONFIG.changeIndex });
    const ell = singleEll(counts);
    for (let t = CONFIG.changeIndex; t < ell.length; t++) { shift.postChangeEllSum += ell[t]; shift.postChangeEllCount++; }
    const idx = firstLikelihoodRatioCusumExceed(ell, calibration.threshold);
    alerts.push(idx);
    if (idx >= 0 && idx < CONFIG.changeIndex) shift.falseAlarmsBeforeChange++;
    if (idx >= CONFIG.changeIndex) { shift.detectedEver++; shift.delaysEver.push(idx - CONFIG.changeIndex); }
  }
  phaseMs.shift = performance.now() - t0;
  const median = (values) => {
    if (values.length === 0) return null;
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  };
  const horizons = {};
  for (const h of CONFIG.horizons) {
    const within = shift.delaysEver.filter((d) => d < h);
    horizons[String(h)] = { detected: within.length, rate: within.length / shift.n, medianDelayAmongDetected: median(within) };
  }
  detector = {
    deltaStar, stateGaps: gaps, calibration,
    baseline: { n: CONFIG.nTest, falseAlarms, falseAlarmRate: falseAlarms / CONFIG.nTest, meanEll: normalEllSum / normalEllCount, ellCount: normalEllCount },
    shift: { n: shift.n, falseAlarmsBeforeChange: shift.falseAlarmsBeforeChange, detectedEver: shift.detectedEver,
      detectedEverRate: shift.detectedEver / shift.n, postChangeMeanEll: shift.postChangeEllSum / shift.postChangeEllCount,
      medianDelayAmongEver: median(shift.delaysEver), horizons },
    alerts, delaysEver: shift.delaysEver, trainingMaxStats: Array.from(trainMax),
  };
}
const elapsedMs = performance.now() - started;
const q1Pass = detector === null ? null : detector.baseline.falseAlarmRate <= CONFIG.requiredBaselineFarMax &&
  detector.shift.horizons['60'].rate >= CONFIG.requiredHorizon60Min &&
  detector.shift.medianDelayAmongEver !== null && detector.shift.medianDelayAmongEver <= CONFIG.requiredMedianDelayMax;
const withinBudget = elapsedMs <= 120000;
const evidence = {
  pilot: 'PILOT-034-state-gap-world-generalization',
  generated_at_utc: new Date().toISOString(),
  prereg: 'PILOT-034-state-gap-world-generalization.md',
  config: CONFIG, trueWorld: P34_WORLDS[worldId], domainAudit: audit,
  fits: {
    k3: { lambdas: fits.k3.lambdas, T: fits.k3.T, converged: fits.k3.converged, iterations: fits.k3.iterations,
      totalLogLik: fits.k3.totalLogLik, valid: fitValid(fits.k3) },
    k4: { lambdas: fits.k4.lambdas, T: fits.k4.T, converged: fits.k4.converged, iterations: fits.k4.iterations,
      totalLogLik: fits.k4.totalLogLik, valid: fitValid(fits.k4) },
  },
  selection: { nSelectTest: CONFIG.nSelectTest, select4Count, select4Rate: selectionRate4, bicPenalty: CONFIG.bicPenalty,
    meanDeltaPerWindowNats: selectDeltas.reduce((a, b) => a + b, 0) / (CONFIG.nSelectTest * CONFIG.windows),
    positiveDeltaCount: selectDeltas.filter((x) => x > 0).length,
    beyondPenaltyCount: select4Count },
  detector,
  decision: { q0ModelSelectionPass: q0Pass, q1DetectorPass: q1Pass, withinBudget, overallWorldPass: q0Pass && q1Pass === true && withinBudget },
  timing: { clock: 'node:perf_hooks performance.now', ...phaseMs, elapsedMs },
};
const text = JSON.stringify(evidence, null, 2) + '\n';
const sha = createHash('sha256').update(text).digest('hex');
const stem = `p34-world-${worldId}`;
writeFileSync(join(EVIDENCE_DIR, `${stem}-evidence.json`), text, 'utf8');
writeFileSync(join(EVIDENCE_DIR, `${stem}-evidence.sha256`), `${sha}  ${stem}-evidence.json\n`, 'utf8');
const brief = {
  world: worldId, trueWorld: P34_WORLDS[worldId], fits: evidence.fits, selection: evidence.selection,
  deltaStar: detector?.deltaStar ?? null, calibration: detector?.calibration ?? null,
  baseline: detector?.baseline ?? null,
  shift: detector ? { ...detector.shift, horizons: detector.shift.horizons } : null,
  decision: evidence.decision, timing: evidence.timing, domainAudit: audit, evidenceSha256: sha,
};
console.log(JSON.stringify(brief, null, 2));
