#!/usr/bin/env node
// PILOT-017: paired random effects of the known-delta=3 oracle alternative vs the three-delta mixture.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { calibrateThreshold } from '../stat-sentinel/detectors.mjs';
import { estimateThreeStatePoissonHmm, INIT3 } from '../stat-sentinel-three-hmm/em3.mjs';
import { maxLikelihoodRatioCusum, firstLikelihoodRatioCusumExceed } from '../stat-sentinel-dual-filter/dual-filter.mjs';
import { buildThreeSeedSets, threeSeedSetsAreDisjoint, generateThreeCounts, THREE } from '../stat-sentinel-three-misspec/three-rng.mjs';
import { pairedEvidence, MIX_DELTAS, KNOWN_DELTA } from './evidence.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const EVIDENCE_DIR = join(HERE, 'evidence');
mkdirSync(EVIDENCE_DIR, { recursive: true });
const started = performance.now();
const CONFIG = Object.freeze({
  windows: 4320, windowSec: 600, changeIndex: 720,
  shiftDelta: 3, nFit: 200, nTrain: 1000, nTest: 2000, nShift: 500,
  targetFalseAlarmRate: 0.005, originalCapRate: 0.015, marginGoalRate: 0.01,
  horizons: Object.freeze([60, 120, 240]),
  em: Object.freeze({ init: INIT3, maxIter: 200, tol: 1e-9, patience: 2 }),
  arms: Object.freeze(['mixture', 'known']),
});

const reference = JSON.parse(readFileSync(join(HERE, '../stat-sentinel-three-hmm/evidence/three-hmm-evidence.json'), 'utf8'));
const seeds = buildThreeSeedSets(CONFIG);
const seedsDisjoint = threeSeedSetsAreDisjoint(seeds);
assert.equal(seedsDisjoint, true, 'three-state seed sets overlap');

const fitData = seeds.fit.map((seed) => generateThreeCounts(seed, { windows: CONFIG.windows }));
const fitStarted = performance.now();
const fit = estimateThreeStatePoissonHmm(fitData, {
  init: { ...INIT3 }, maxIter: CONFIG.em.maxIter, tol: CONFIG.em.tol, patience: CONFIG.em.patience,
});
const fitMs = performance.now() - fitStarted;
assert.equal(fit.converged, true, 'PILOT-016 reference EM did not converge');
for (let i = 0; i < 3; i++) {
  assert.ok(Math.abs(fit.lambdas[i] - reference.fit.lambdas[i]) < 1e-12, `lambda drift at state ${i}`);
  for (let j = 0; j < 3; j++) assert.ok(Math.abs(fit.T[i][j] - reference.fit.T[i][j]) < 1e-12, `T drift at ${i},${j}`);
}
const model = { lambdas: fit.lambdas, T: fit.T };

// Train each arm's threshold on its own maximum CUSUM from the same 1000 normal streams.
const trainMax = { mixture: new Float64Array(CONFIG.nTrain), known: new Float64Array(CONFIG.nTrain) };
for (let i = 0; i < seeds.train.length; i++) {
  const counts = generateThreeCounts(seeds.train[i], { windows: CONFIG.windows });
  const ev = pairedEvidence(counts, model);
  for (const arm of CONFIG.arms) trainMax[arm][i] = maxLikelihoodRatioCusum(ev[arm]);
}
const calibration = {};
for (const arm of CONFIG.arms) {
  calibration[arm] = calibrateThreshold(trainMax[arm], CONFIG.targetFalseAlarmRate);
  assert.equal(calibration[arm].allowed, 5);
}

const baseline = {};
for (const arm of CONFIG.arms) baseline[arm] = { n: CONFIG.nTest, falseAlarms: 0, ellCount: 0, ellSum: 0 };
for (const seed of seeds.test) {
  const counts = generateThreeCounts(seed, { windows: CONFIG.windows });
  const ev = pairedEvidence(counts, model);
  for (const arm of CONFIG.arms) {
    const ell = ev[arm];
    const b = baseline[arm];
    if (firstLikelihoodRatioCusumExceed(ell, calibration[arm].threshold) >= 0) b.falseAlarms++;
    for (let t = 0; t < ell.length; t++) { b.ellSum += ell[t]; b.ellCount++; }
  }
}
for (const arm of CONFIG.arms) {
  const b = baseline[arm];
  baseline[arm] = {
    n: b.n,
    falseAlarms: b.falseAlarms,
    falseAlarmRate: b.falseAlarms / b.n,
    meanEll: b.ellSum / b.ellCount,
    ellCount: b.ellCount,
  };
}

function median(values) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

const shift = {};
for (const arm of CONFIG.arms) {
  shift[arm] = {
    n: CONFIG.nShift, falseAlarmsBeforeChange: 0, detectedEver: 0,
    postChangeEllCount: 0, postChangeEllSum: 0, delaysEver: [], horizons: {},
  };
}
let paired60 = { both: 0, onlyMixture: 0, onlyKnown: 0, neither: 0 };
const alerts = [];
for (const seed of seeds.shift3) {
  const counts = generateThreeCounts(seed, { windows: CONFIG.windows, shiftDelta: CONFIG.shiftDelta, changeIndex: CONFIG.changeIndex });
  const ev = pairedEvidence(counts, model);
  const first = {};
  for (const arm of CONFIG.arms) {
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
for (const arm of CONFIG.arms) {
  const s = shift[arm];
  const delays = s.delaysEver;
  const horizons = {};
  for (const h of CONFIG.horizons) {
    const within = delays.filter((d) => d < h);
    horizons[String(h)] = {
      detected: within.length,
      rate: within.length / s.n,
      medianDelayAmongDetected: median(within),
      delaysWithin: within,
    };
  }
  shift[arm] = {
    n: s.n,
    falseAlarmsBeforeChange: s.falseAlarmsBeforeChange,
    detectedEver: s.detectedEver,
    detectedEverRate: s.detectedEver / s.n,
    postChangeMeanEll: s.postChangeEllSum / s.postChangeEllCount,
    postChangeEllCount: s.postChangeEllCount,
    medianDelayAmongEver: median(delays),
    delaysEver: delays,
    horizons,
  };
}

const elapsedMs = performance.now() - started;
const mixture = {
  altDeltas: MIX_DELTAS,
  combination: 'equal-weight mixture of H1 delta in {1.5,3,4.5}; logmeanexp - log3 - log H0',
  calibration: calibration.mixture, baseline: baseline.mixture, shift: shift.mixture,
};
const known = {
  altDeltas: [KNOWN_DELTA],
  combination: 'single H1 delta=3 oracle alternative; log p_delta3 - log p_H0',
  calibration: calibration.known, baseline: baseline.known, shift: shift.known,
};
const evidence = {
  pilot: 'PILOT-017-known-delta-vs-mixture',
  generated_at_utc: new Date().toISOString(),
  runtime: { node: process.version, platform: process.platform, arch: process.arch, runtime_llm_calls: 0, runtime_external_dependencies: [] },
  config: CONFIG,
  trueThreeStateWorld: THREE,
  dataSplit: {
    nFit: seeds.fit.length, nTrain: seeds.train.length, nTest: seeds.test.length, nShift: seeds.shift3.length,
    fourSeedSetsDisjoint: seedsDisjoint,
    note: 'same prefixes of PILOT-015 THREE_DOMAINS as PILOT-016; model-fix paired retest, not independent confirmation',
  },
  fit: { ...fit, fitMs },
  estimatedModel: model,
  calibrationTarget: CONFIG.targetFalseAlarmRate,
  arms: { mixture, known },
  pairedShift60: paired60,
  alerts,
  timing: {
    clock: 'node:perf_hooks performance.now',
    scope: 'three-state EM fit + paired training calibration + held-out normal + shifted evaluation, excluding I/O',
    fitMs, elapsedMs,
  },
};
const evidenceText = JSON.stringify(evidence, null, 2) + '\n';
const evidenceSha256 = createHash('sha256').update(evidenceText).digest('hex');
writeFileSync(join(EVIDENCE_DIR, 'known-delta-evidence.json'), evidenceText, 'utf8');
writeFileSync(join(EVIDENCE_DIR, 'known-delta-evidence.sha256'), evidenceSha256 + '  known-delta-evidence.json\n', 'utf8');

const compactArm = (a) => ({
  threshold: a.calibration.threshold,
  allowed: a.calibration.allowed,
  trainingFalseAlarms: a.calibration.trainFalseAlarms,
  baselineN: a.baseline.n,
  baselineFalseAlarms: a.baseline.falseAlarms,
  baselineFalseAlarmRate: a.baseline.falseAlarmRate,
  meanNormalEll: a.baseline.meanEll,
  meanShiftedPostChangeEll: a.shift.postChangeMeanEll,
  falseAlarmsBeforeChange: a.shift.falseAlarmsBeforeChange,
  detectedEver: a.shift.detectedEver,
  medianDelayEver: a.shift.medianDelayAmongEver,
  horizons: Object.fromEntries(Object.entries(a.shift.horizons).map(([h, x]) => [h, {
    detected: x.detected, rate: x.rate, medianDelayAmongDetected: x.medianDelayAmongDetected,
  }])),
});
console.log(JSON.stringify({
  fit: { lambdas: fit.lambdas, converged: fit.converged, iterations: fit.iterations, fitMs },
  mixture: compactArm(mixture),
  known: compactArm(known),
  pairedShift60: paired60,
  elapsedMs,
  evidenceSha256,
}, null, 2));
