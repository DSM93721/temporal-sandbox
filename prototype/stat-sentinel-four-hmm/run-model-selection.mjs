#!/usr/bin/env node
// PILOT-029 stage 1: fit 3- and 4-state Poisson HMMs to normal streams and select by held-out BIC.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { mixSeed } from '../stat-sentinel/rng.mjs';
import { generateScaledFourCounts, FOUR_WORLD } from '../stat-sentinel-known-delta/four-rng.mjs';
import { generateScaledThreeCounts, RATE_WORLD } from '../stat-sentinel-known-delta/rate-rng.mjs';
import { estimatePoissonHmm, quantileInit } from './generic-em.mjs';
import { streamLogLik } from './hmm-evidence.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const EVIDENCE_DIR = join(HERE, 'evidence');
mkdirSync(EVIDENCE_DIR, { recursive: true });
const truthArg = process.argv[2];
if (!['four', 'three'].includes(truthArg)) {
  throw new Error('usage: node run-model-selection.mjs four|three');
}

const CONFIG = Object.freeze({
  windows: 4320, k: 4, nFit: 100, nTest: 4000,
  candidateStates: Object.freeze([3, 4]),
  em: Object.freeze({ maxIter: 160, tol: 1e-7, patience: 2 }),
  targetSelect4RateTruth4: 0.95, maxSelect4RateTruth3: 0.01,
  perStreamBicPenalty: (7 / 2) * Math.log(4320),
  truth: truthArg,
  domains: truthArg === 'four'
    ? Object.freeze({ fit: 0xa619e4a1, test: 0xa619e4a2 })
    : Object.freeze({ fit: 0xb72af5b1, test: 0xb72af5b2 }),
});
const generate = truthArg === 'four' ? generateScaledFourCounts : generateScaledThreeCounts;
const world = truthArg === 'four' ? FOUR_WORLD : RATE_WORLD;
const started = performance.now();

const seeds = {
  fit: Array.from({ length: CONFIG.nFit }, (_, i) => mixSeed(CONFIG.domains.fit, i)),
  test: Array.from({ length: CONFIG.nTest }, (_, i) => mixSeed(CONFIG.domains.test, i)),
};
const all = new Set([...seeds.fit, ...seeds.test]);
assert.equal(all.size, CONFIG.nFit + CONFIG.nTest, 'P29 current seeds overlap');

const priorDomains = [
  [0x4b21a4f1, 400], [0x4b21a4f2, 2000], [0x4b21a4f3, 4000], [0x4b21a4f4, 1000],
  [0x5c32b5a1, 400], [0x5c32b5a2, 2000], [0x5c32b5a3, 4000], [0x5c32b5a4, 1000],
  [0x6d43c6b1, 400], [0x6d43c6b2, 2000], [0x6d43c6b3, 4000], [0x6d43c6b4, 1000],
  [0x7e54d7c1, 200], [0x7e54d7c2, 2000], [0x7e54d7c3, 4000], [0x7e54d7c4, 1000],
  [0x8f65e8d1, 200], [0x8f65e8d2, 2000], [0x8f65e8d3, 4000], [0x8f65e8d4, 1000],
  [0x51a7e501, 400], [0x51a7e502, 1500], [0x7e57c503, 4000], [0x7e57c504, 1000],
  [0x51a7e101, 3000], [0x7e57b202, 5000], [0x7e57b203, 1000],
];
const priorSeeds = new Set(priorDomains.flatMap(([domain, n]) => Array.from({ length: n }, (_, i) => mixSeed(domain, i))));
let overlapPrior = 0;
for (const x of all) if (priorSeeds.has(x)) overlapPrior++;
assert.equal(overlapPrior, 0, 'P29 seeds overlap prior domains');

const fitData = seeds.fit.map((seed) => generate(seed, { windows: CONFIG.windows, k: CONFIG.k }));
let emittedSum = 0, emittedSumSq = 0, emittedCount = 0;
for (const seq of fitData) for (const x of seq) { emittedSum += x; emittedSumSq += x * x; emittedCount++; }
const fits = {};
for (const K of CONFIG.candidateStates) {
  const t = performance.now();
  const fit = estimatePoissonHmm(fitData, {
    init: quantileInit(fitData, K),
    maxIter: CONFIG.em.maxIter, tol: CONFIG.em.tol, patience: CONFIG.em.patience,
  });
  fits[`k${K}`] = { ...fit, fitMs: performance.now() - t, init: quantileInit(fitData, K) };
}
const fitValid = (fit) => fit.lambdas.length > 0 && fit.lambdas.every((x) => Number.isFinite(x) && x > 0) &&
  fit.T.every((row) => row.every((x) => Number.isFinite(x) && x >= 0) &&
    Math.abs(row.reduce((a, b) => a + b, 0) - 1) < 1e-8) && Number.isFinite(fit.totalLogLik);

const ll3 = [], ll4 = [], delta = [], bicDelta = [];
let sum3 = 0, sum4 = 0, select4Count = 0;
const evalStarted = performance.now();
for (let i = 0; i < seeds.test.length; i++) {
  const counts = generate(seeds.test[i], { windows: CONFIG.windows, k: CONFIG.k });
  const a = streamLogLik(counts, fits.k3.lambdas, fits.k3.T);
  const b = streamLogLik(counts, fits.k4.lambdas, fits.k4.T);
  const d = b - a;
  ll3.push(a); ll4.push(b); delta.push(d);
  bicDelta.push(d - CONFIG.perStreamBicPenalty);
  sum3 += a; sum4 += b;
  if (d > CONFIG.perStreamBicPenalty) select4Count++;
}
const evalMs = performance.now() - evalStarted;

function quantile(values, q) {
  const sorted = [...values].sort((a, b) => a - b);
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos), hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}
function summarize(values) {
  return { min: Math.min(...values), median: quantile(values, 0.5), max: Math.max(...values) };
}

const selection = {
  nTest: CONFIG.nTest,
  select4Count, select4Rate: select4Count / CONFIG.nTest, select3Count: CONFIG.nTest - select4Count,
  meanDeltaPerWindowNats: (sum4 - sum3) / (CONFIG.nTest * CONFIG.windows),
  totalDeltaNats: sum4 - sum3,
  deltaPerStream: summarize(delta),
  bicDeltaPerStream: summarize(bicDelta),
  positiveDeltaCount: delta.filter((x) => x > 0).length,
  beyondPenaltyCount: select4Count,
};
const q1Pass = truthArg === 'four'
  ? fitValid(fits.k3) && fitValid(fits.k4) && selection.select4Rate >= CONFIG.targetSelect4RateTruth4
  : null;
const q2Pass = truthArg === 'three'
  ? fitValid(fits.k3) && fitValid(fits.k4) && selection.select4Rate <= CONFIG.maxSelect4RateTruth3
  : null;
const elapsedMs = performance.now() - started;
const timing = {
  clock: 'node:perf_hooks performance.now',
  scope: 'stage-1 normal-data EM model selection for one truth world; generated in memory, excluding final evidence I/O',
  fitMsK3: fits.k3.fitMs, fitMsK4: fits.k4.fitMs, selectionEvalMs: evalMs, elapsedMs,
};
const evidence = {
  pilot: 'PILOT-029-fitted-model-selection',
  stage: 'normal-data-selection',
  generated_at_utc: new Date().toISOString(),
  config: CONFIG,
  fixedWorld: world,
  dataSplit: {
    nFit: CONFIG.nFit, nTest: CONFIG.nTest, freshSeedDomainsDisjoint: all.size === CONFIG.nFit + CONFIG.nTest,
    freshNewSeedCount: all.size, overlapWithPriorListedSeeds: overlapPrior,
    note: 'fresh fit/test seed domains; fit streams only normal; candidate models fitted independently on the same fit set',
  },
  generatorSanity: {
    nFitWindows: emittedCount, mean: emittedSum / emittedCount,
    variance: emittedSumSq / emittedCount - (emittedSum / emittedCount) ** 2,
  },
  fits,
  selection,
  decision: {
    q1Truth4SelectRatePass: q1Pass,
    q2Truth3FalseSelectRatePass: q2Pass,
    fitValidK3: fitValid(fits.k3), fitValidK4: fitValid(fits.k4),
    boundary: 'held-out predictive log likelihood; 4-state selected only when deltaLL exceeds (7/2)*ln(4320) nats; no oracle parameters',
  },
  perStream: { ll3, ll4, delta, bicDelta },
  timing,
};
const text = JSON.stringify(evidence, null, 2) + '\n';
const sha = createHash('sha256').update(text).digest('hex');
const stem = `four-model-selection-${truthArg}`;
writeFileSync(join(EVIDENCE_DIR, `${stem}-evidence.json`), text, 'utf8');
writeFileSync(join(EVIDENCE_DIR, `${stem}-evidence.sha256`), `${sha}  ${stem}-evidence.json\n`, 'utf8');
console.log(JSON.stringify({
  truth: truthArg, split: evidence.dataSplit, generatorSanity: evidence.generatorSanity,
  fits: Object.fromEntries(Object.entries(fits).map(([K, f]) => [K, {
    lambdas: f.lambdas, diagonal: f.T.map((row, i) => row[i]), converged: f.converged,
    iterations: f.iterations, totalLogLik: f.totalLogLik, fitMs: f.fitMs,
  }])),
  selection, decision: evidence.decision, timing, evidenceSha256: sha,
}, null, 2));
