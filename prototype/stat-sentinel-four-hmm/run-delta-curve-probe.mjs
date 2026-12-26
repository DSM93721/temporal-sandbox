#!/usr/bin/env node
// PILOT-031 stage 0: exploratory single-delta predictive-evidence curve on reused P29B streams.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { mixSeed } from '../stat-sentinel/rng.mjs';
import { generateScaledFourCounts, FOUR_WORLD } from '../stat-sentinel-known-delta/four-rng.mjs';
import { firstLikelihoodRatioCusumExceed } from '../stat-sentinel-dual-filter/dual-filter.mjs';
import { forwardPredictiveLogLik, logFactorials } from './generic-em.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const EVIDENCE_DIR = join(HERE, 'evidence');
mkdirSync(EVIDENCE_DIR, { recursive: true });
const started = performance.now();
const SOURCE_PATH = join(EVIDENCE_DIR, 'four-fresh-selected-detector-evidence.json');
const sourceText = readFileSync(SOURCE_PATH, 'utf8');
const sourceSha = createHash('sha256').update(sourceText).digest('hex');
const sidecar = readFileSync(join(EVIDENCE_DIR, 'four-fresh-selected-detector-evidence.sha256'), 'utf8').trim().split(/\s+/)[0];
assert.equal(sourceSha, sidecar);
const source = JSON.parse(sourceText);
const fitted4 = source.sourceModel.fitted4;
assert.equal(fitted4.lambdas.length, 4);
const threshold = source.arm.calibration.threshold;
const CONFIG = Object.freeze({
  nNormal: 200, nShift: 200, windows: 4320, k: 4, changeIndex: 720,
  deltas: Object.freeze([4, 6, 8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 20]),
  normalDomain: 0xd94c17d2, shiftDomain: 0xd94c17d4,
  reusedP29BThreshold: threshold,
});
const stats = Object.fromEntries(CONFIG.deltas.map((d) => [d, {
  normalEllSum: 0, normalWindows: 0, normalAlarms: 0,
  shiftPostEllSum: 0, shiftPostWindows: 0, shiftPostPositive: 0,
  shiftAlarmsEver: 0, shiftAlarmsWithin60: 0,
}]));

function processStream(counts, isShift) {
  let max = 0;
  for (const x of counts) if (x > max) max = x;
  const lf = logFactorials(max);
  const l0 = forwardPredictiveLogLik(counts, fitted4.lambdas, fitted4.T, lf);
  for (const d of CONFIG.deltas) {
    const alt = forwardPredictiveLogLik(counts, fitted4.lambdas.map((x) => x + d), fitted4.T, lf);
    const ell = new Float64Array(counts.length);
    const s = stats[d];
    for (let t = 0; t < counts.length; t++) {
      ell[t] = alt[t] - l0[t];
      if (!isShift) s.normalEllSum += ell[t];
      else {
        s.shiftPostEllSum += ell[t];
        if (ell[t] > 0) s.shiftPostPositive++;
      }
    }
    if (!isShift) { s.normalWindows += counts.length; if (firstLikelihoodRatioCusumExceed(ell, threshold) >= 0) s.normalAlarms++; }
    else {
      s.shiftPostWindows += counts.length - CONFIG.changeIndex;
      const idx = firstLikelihoodRatioCusumExceed(ell, threshold);
      if (idx >= CONFIG.changeIndex) { s.shiftAlarmsEver++; if (idx - CONFIG.changeIndex < 60) s.shiftAlarmsWithin60++; }
    }
  }
}

for (let i = 0; i < CONFIG.nNormal; i++) processStream(generateScaledFourCounts(mixSeed(CONFIG.normalDomain, i), { windows: CONFIG.windows, k: CONFIG.k }), false);
for (let i = 0; i < CONFIG.nShift; i++) processStream(generateScaledFourCounts(mixSeed(CONFIG.shiftDomain, i), { windows: CONFIG.windows, k: CONFIG.k, shiftDelta: 3, changeIndex: CONFIG.changeIndex }), true);

const rows = CONFIG.deltas.map((d) => {
  const s = stats[d];
  return {
    delta: d,
    meanNormalEll: s.normalEllSum / s.normalWindows,
    meanShiftPostEll: s.shiftPostEllSum / s.shiftPostWindows,
    shiftPostPositiveFraction: s.shiftPostPositive / s.shiftPostWindows,
    normalAlarmRateAtFrozenThreshold: s.normalAlarms / CONFIG.nNormal,
    shiftDetectedEver: s.shiftAlarmsEver,
    shiftDetectedWithin60: s.shiftAlarmsWithin60,
    shiftWithin60RateAtFrozenThreshold: s.shiftAlarmsWithin60 / CONFIG.nShift,
  };
});
rows.sort((a, b) => b.meanShiftPostEll - a.meanShiftPostEll);
const elapsedMs = performance.now() - started;
const evidence = {
  pilot: 'PILOT-031-stage0-delta-curve-probe',
  generated_at_utc: new Date().toISOString(),
  prereg: 'PILOT-031-delta-prior-repair.md',
  config: CONFIG, fixedWorld: FOUR_WORLD,
  source: { path: 'evidence/four-fresh-selected-detector-evidence.json', sha256: sourceSha, fitted4, reusedP29BThreshold: threshold },
  rowsSortedByShiftEvidence: rows,
  decision: {
    bestDeltaByShiftEvidence: rows[0].delta,
    oracleDelta12Rank: rows.findIndex((r) => r.delta === 12) + 1,
    note: 'exploratory/reused-data ranking only; threshold was calibrated for the old mixture, so alarm rates are descriptive not confirmatory',
  },
  timing: { clock: 'node:perf_hooks performance.now', elapsedMs, budgetMs: 60000, withinBudget: elapsedMs <= 60000 },
};
const text = JSON.stringify(evidence, null, 2) + '\n';
const sha = createHash('sha256').update(text).digest('hex');
writeFileSync(join(EVIDENCE_DIR, 'delta-curve-probe.json'), text, 'utf8');
writeFileSync(join(EVIDENCE_DIR, 'delta-curve-probe.sha256'), `${sha}  delta-curve-probe.json\n`, 'utf8');
console.log(JSON.stringify({ rows, decision: evidence.decision, timing: evidence.timing, evidenceSha256: sha }, null, 2));
