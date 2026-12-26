#!/usr/bin/env node
// PILOT-021: fresh seed domains, k=4, unknown-delta mixture vs known-delta=12 oracle.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { calibrateThreshold } from '../stat-sentinel/detectors.mjs';
import { maxLikelihoodRatioCusum, firstLikelihoodRatioCusumExceed } from '../stat-sentinel-dual-filter/dual-filter.mjs';
import { estimateThreeStatePoissonHmm, INIT3 } from '../stat-sentinel-three-hmm/em3.mjs';
import { mixSeed } from '../stat-sentinel/rng.mjs';
import { buildThreeSeedSets } from '../stat-sentinel-three-misspec/three-rng.mjs';
import { generateScaledThreeCounts, RATE_WORLD } from './rate-rng.mjs';
import { pairedEvidence } from './evidence.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const EVIDENCE_DIR = join(HERE, 'evidence');
mkdirSync(EVIDENCE_DIR, { recursive: true });
const started = performance.now();
const CONFIG = Object.freeze({
  windows: 4320, windowSec: 600, changeIndex: 720,
  k: 4, shiftDeltaOriginalUnits: 3,
  nFit: 400, nTrain: 2000, nTest: 4000, nShift: 1000,
  targetFalseAlarmRate: 0.005, originalCapRate: 0.015, marginGoalRate: 0.01, stricterMarginRate: 0.0075,
  horizons: Object.freeze([60, 120, 240]),
  em: Object.freeze({ maxIter: 200, tol: 1e-9, patience: 2 }),
  domains: Object.freeze({ fit: 0x4b21a4f1, train: 0x4b21a4f2, test: 0x4b21a4f3, shift: 0x4b21a4f4 }),
  mixDeltas: Object.freeze([6, 12, 18]), knownDelta: 12,
});
const seeds = Object.fromEntries(Object.entries(CONFIG.domains).map(([role, domain]) => [
  role, Array.from({ length: role === 'shift' ? CONFIG.nShift : role === 'train' ? CONFIG.nTrain : role === 'test' ? CONFIG.nTest : CONFIG.nFit }, (_, i) => mixSeed(domain, i)),
]));
// Names used by the runner and evidence.
seeds.shift3 = seeds.shift;
const newAll = new Set([...seeds.fit, ...seeds.train, ...seeds.test, ...seeds.shift]);
const newCount = CONFIG.nFit + CONFIG.nTrain + CONFIG.nTest + CONFIG.nShift;
const newDisjoint = newAll.size === newCount;
const oldMax = buildThreeSeedSets({ nFit: 400, nTrain: 1500, nTest: 4000, nShift: 1000 });
const oldAll = new Set(Object.values(oldMax).flat());
let oldOverlap = 0;
for (const seed of newAll) if (oldAll.has(seed)) oldOverlap++;
assert.equal(newDisjoint, true, 'fresh seed domains overlap each other');
assert.equal(oldOverlap, 0, 'fresh seed domains overlap old THREE_DOMAINS');

const fitData = seeds.fit.map((seed) => generateScaledThreeCounts(seed, { windows: CONFIG.windows, k: CONFIG.k }));
let emittedSum = 0, emittedSumSq = 0, emittedCount = 0;
for (const seq of fitData) for (const x of seq) { emittedSum += x; emittedSumSq += x * x; emittedCount++; }
const init = { lambdas: INIT3.lambdas.map((x) => x * CONFIG.k), stay: INIT3.stay, off: INIT3.off };
const fitStarted = performance.now();
const fit = estimateThreeStatePoissonHmm(fitData, {
  init, maxIter: CONFIG.em.maxIter, tol: CONFIG.em.tol, patience: CONFIG.em.patience,
});
const fitMs = performance.now() - fitStarted;
const model = { lambdas: fit.lambdas, T: fit.T, mixDeltas: CONFIG.mixDeltas, knownDelta: CONFIG.knownDelta };

const trainMax = { mixture: new Float64Array(CONFIG.nTrain), known: new Float64Array(CONFIG.nTrain) };
for (let i = 0; i < seeds.train.length; i++) {
  const counts = generateScaledThreeCounts(seeds.train[i], { windows: CONFIG.windows, k: CONFIG.k });
  const ev = pairedEvidence(counts, model);
  trainMax.mixture[i] = maxLikelihoodRatioCusum(ev.mixture);
  trainMax.known[i] = maxLikelihoodRatioCusum(ev.known);
}
const calibration = {};
for (const arm of ['mixture', 'known']) {
  calibration[arm] = calibrateThreshold(trainMax[arm], CONFIG.targetFalseAlarmRate);
  assert.equal(calibration[arm].allowed, 10, `arm ${arm}: expected allowed 10`);
}

const baseline = {};
for (const arm of ['mixture', 'known']) baseline[arm] = { n: CONFIG.nTest, falseAlarms: 0, ellCount: 0, ellSum: 0 };
for (const seed of seeds.test) {
  const counts = generateScaledThreeCounts(seed, { windows: CONFIG.windows, k: CONFIG.k });
  const ev = pairedEvidence(counts, model);
  for (const arm of ['mixture', 'known']) {
    const ell = ev[arm], b = baseline[arm];
    if (firstLikelihoodRatioCusumExceed(ell, calibration[arm].threshold) >= 0) b.falseAlarms++;
    for (let t = 0; t < ell.length; t++) { b.ellSum += ell[t]; b.ellCount++; }
  }
}
for (const arm of ['mixture', 'known']) {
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
for (const arm of ['mixture', 'known']) {
  shift[arm] = {
    n: CONFIG.nShift, falseAlarmsBeforeChange: 0, detectedEver: 0,
    postChangeEllCount: 0, postChangeEllSum: 0, delaysEver: [],
  };
}
const paired60 = { both: 0, onlyMixture: 0, onlyKnown: 0, neither: 0 };
const alerts = [];
for (const seed of seeds.shift3) {
  const counts = generateScaledThreeCounts(seed, {
    windows: CONFIG.windows, k: CONFIG.k,
    shiftDelta: CONFIG.shiftDeltaOriginalUnits, changeIndex: CONFIG.changeIndex,
  });
  const ev = pairedEvidence(counts, model);
  const first = {};
  for (const arm of ['mixture', 'known']) {
    const ell = ev[arm], s = shift[arm];
    for (let t = CONFIG.changeIndex; t < ell.length; t++) { s.postChangeEllSum += ell[t]; s.postChangeEllCount++; }
    const idx = firstLikelihoodRatioCusumExceed(ell, calibration[arm].threshold);
    first[arm] = idx;
    if (idx >= 0 && idx < CONFIG.changeIndex) s.falseAlarmsBeforeChange++;
    if (idx >= CONFIG.changeIndex) {
      s.detectedEver++;
      s.delaysEver.push(idx - CONFIG.changeIndex);
    }
  }
  alerts.push({ mixture: first.mixture, known: first.known });
  const m60 = first.mixture >= CONFIG.changeIndex && first.mixture - CONFIG.changeIndex < 60;
  const k60 = first.known >= CONFIG.changeIndex && first.known - CONFIG.changeIndex < 60;
  if (m60 && k60) paired60.both++;
  else if (m60) paired60.onlyMixture++;
  else if (k60) paired60.onlyKnown++;
  else paired60.neither++;
}
for (const arm of ['mixture', 'known']) {
  const s = shift[arm], delays = s.delaysEver;
  const horizons = {};
  for (const h of CONFIG.horizons) {
    const within = delays.filter((d) => d < h);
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
    medianDelayAmongEver: median(delays), delaysEver: delays, horizons,
  };
}
const elapsedMs = performance.now() - started;
const meanEmitted = emittedSum / emittedCount;
const varianceEmitted = emittedSumSq / emittedCount - meanEmitted * meanEmitted;
const evidence = {
  pilot: 'PILOT-021-independent-rate-unknown-delta',
  generated_at_utc: new Date().toISOString(),
  runtime: { node: process.version, platform: process.platform, arch: process.arch, runtime_llm_calls: 0, runtime_external_dependencies: [] },
  config: CONFIG, trueRateWorld: RATE_WORLD,
  dataSplit: {
    nFit: CONFIG.nFit, nTrain: CONFIG.nTrain, nTest: CONFIG.nTest, nShift: CONFIG.nShift,
    freshSeedDomainsDisjoint: newDisjoint, freshNewSeedCount: newAll.size,
    overlapWithOldThreeDomainsMaxPrefixes: oldOverlap,
    oldPrefixSizesChecked: { nFit: 400, nTrain: 1500, nTest: 4000, nShift: 1000 },
    note: 'new seed domains never used by PILOT-015..020; independent of those generated streams, but same researcher-chosen model family and synthetic world',
  },
  generatorSanity: {
    nFitWindows: emittedCount, mean: meanEmitted, variance: varianceEmitted,
    targetMean: 6 * CONFIG.k, targetVariance: 6 * CONFIG.k + (32 / 3) * CONFIG.k * CONFIG.k,
  },
  fit: { ...fit, fitMs, normalizedLambdas: fit.lambdas.map((x) => x / CONFIG.k) },
  estimatedModel: { lambdas: fit.lambdas, T: fit.T },
  arms: {
    mixture: {
      altDeltas: CONFIG.mixDeltas,
      combination: 'equal-weight predictive mixture over delta={6,12,18}; logmeanexp - log3 - log H0',
      calibration: calibration.mixture, baseline: baseline.mixture, shift: shift.mixture,
    },
    known: {
      altDeltas: [CONFIG.knownDelta],
      combination: 'known delta=12 oracle; log p_delta12 - log p_H0',
      calibration: calibration.known, baseline: baseline.known, shift: shift.known,
    },
  },
  pairedShift60: paired60, alerts,
  timing: {
    clock: 'node:perf_hooks performance.now',
    scope: 'fresh-domain k=4 EM fit + paired train calibration + held-out normal + shifted evaluation, excluding I/O',
    fitMs, elapsedMs,
  },
};
const evidenceText = JSON.stringify(evidence, null, 2) + '\n';
const evidenceSha256 = createHash('sha256').update(evidenceText).digest('hex');
writeFileSync(join(EVIDENCE_DIR, 'independent-rate-evidence.json'), evidenceText, 'utf8');
writeFileSync(join(EVIDENCE_DIR, 'independent-rate-evidence.sha256'), evidenceSha256 + '  independent-rate-evidence.json\n', 'utf8');

const compactArm = (a) => ({
  threshold: a.calibration.threshold, allowed: a.calibration.allowed, trainingFalseAlarms: a.calibration.trainFalseAlarms,
  baselineN: a.baseline.n, baselineFalseAlarms: a.baseline.falseAlarms, baselineFalseAlarmRate: a.baseline.falseAlarmRate,
  meanNormalEll: a.baseline.meanEll, meanShiftedPostChangeEll: a.shift.postChangeMeanEll,
  falseAlarmsBeforeChange: a.shift.falseAlarmsBeforeChange, detectedEver: a.shift.detectedEver,
  medianDelayEver: a.shift.medianDelayAmongEver,
  horizons: Object.fromEntries(Object.entries(a.shift.horizons).map(([h, x]) => [h, {
    detected: x.detected, rate: x.rate, medianDelayAmongDetected: x.medianDelayAmongDetected,
  }])),
});
console.log(JSON.stringify({
  domainsDisjoint: newDisjoint, oldOverlap,
  fit: { converged: fit.converged, iterations: fit.iterations, fitMs, lambdas: fit.lambdas, normalizedLambdas: fit.lambdas.map((x) => x / CONFIG.k), T: fit.T },
  generatorSanity: evidence.generatorSanity,
  mixture: compactArm(evidence.arms.mixture), known: compactArm(evidence.arms.known), pairedShift60: paired60,
  elapsedMs, evidenceSha256,
}, null, 2));
