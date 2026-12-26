#!/usr/bin/env node
// PILOT-044: real-data fidelity probe on public NYC taxi 30-minute counts.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { quantileInit, logFactorials } from './generic-em.mjs';
import { estimatePoissonHmmStable, forwardPredictiveLogLikStable } from './generic-em-stable.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const EVIDENCE_DIR = join(HERE, 'evidence');
mkdirSync(EVIDENCE_DIR, { recursive: true });
const DATA_PATH = join(ROOT, 'data', 'nyc_taxi_NAB.csv');
const SOURCE_URL = 'https://raw.githubusercontent.com/numenta/NAB/master/data/realKnownCause/nyc_taxi.csv';
const started = performance.now();
const dataText = readFileSync(DATA_PATH, 'utf8');
const dataSha = createHash('sha256').update(dataText).digest('hex');
const rows = dataText.trim().split(/\r?\n/).slice(1).map((line) => {
  const [timestamp, value] = line.split(',');
  return { timestamp, value: Number(value) };
});
if (rows.length !== 10320) throw new Error('unexpected row count');
const nTrain = 7224;
const train = rows.slice(0, nTrain), test = rows.slice(nTrain);
const trainCounts = train.map((r) => r.value), testCounts = test.map((r) => r.value);
if (trainCounts.some((x) => !Number.isInteger(x) || x < 0) || testCounts.some((x) => !Number.isInteger(x) || x < 0)) throw new Error('non-count data');
const mean = trainCounts.reduce((a, b) => a + b, 0) / trainCounts.length;
const second = trainCounts.reduce((a, b) => a + b * b, 0) / trainCounts.length;
const variance = second - mean * mean;

const t0 = performance.now();
const fit = estimatePoissonHmmStable([trainCounts], {
  init: quantileInit([trainCounts], 4),
  maxIter: 160, tol: 1e-7, patience: 2,
});
const fitMs = performance.now() - t0;

const maxCount = Math.max(...trainCounts, ...testCounts);
const lf = logFactorials(maxCount);
const hmmLL = forwardPredictiveLogLikStable(testCounts, fit.lambdas, fit.T);
const iidLL = new Float64Array(testCounts.length);
for (let i = 0; i < testCounts.length; i++) iidLL[i] = -mean + testCounts[i] * Math.log(mean) - lf[testCounts[i]];

function bucket(ts) {
  const d = new Date(ts.replace(' ', 'T') + 'Z');
  const hour = d.getUTCHours(), minute = d.getUTCMinutes();
  return `${d.getUTCDay()}-${hour * 2 + Math.floor(minute / 30)}`;
}
const sums = new Map(), counts = new Map();
for (const r of train) {
  const b = bucket(r.timestamp);
  sums.set(b, (sums.get(b) ?? 0) + r.value);
  counts.set(b, (counts.get(b) ?? 0) + 1);
}
const bucketMeans = new Map([...sums].map(([b, s]) => [b, s / counts.get(b)]));
let seasonalFallbacks = 0;
const seasonalLL = new Float64Array(testCounts.length);
for (let i = 0; i < testCounts.length; i++) {
  const ts = test[i].timestamp; const b = bucket(ts);
  let mu = bucketMeans.get(b);
  if (mu === undefined) { mu = mean; seasonalFallbacks++; }
  seasonalLL[i] = -mu + testCounts[i] * Math.log(mu) - lf[testCounts[i]];
}
function avg(a) { let s = 0; for (const x of a) s += x; return s / a.length; }
const meanHmm = avg(hmmLL), meanIid = avg(iidLL), meanSeasonal = avg(seasonalLL);
const elapsedMs = performance.now() - started;
const evidence = {
  pilot: 'PILOT-044-real-taxi-fidelity',
  generated_at_utc: new Date().toISOString(),
  prereg: 'PILOT-044-real-taxi-fidelity.md',
  data: {
    sourceUrl: SOURCE_URL, localPath: 'research-temporal-sandbox/data/nyc_taxi_NAB.csv', sha256: dataSha,
    rows: rows.length, firstTimestamp: rows[0].timestamp, lastTimestamp: rows.at(-1).timestamp,
    trainRows: nTrain, testRows: test.length, firstTestTimestamp: test[0].timestamp, lastTestTimestamp: test.at(-1).timestamp,
  },
  trainStats: { mean, variance, overdispersion: variance / mean, min: Math.min(...trainCounts), max: Math.max(...trainCounts) },
  model: {
    type: '4-state homogeneous Poisson HMM, stable scaled Baum-Welch', fitMs,
    lambdas: fit.lambdas, T: fit.T, converged: fit.converged, iterations: fit.iterations,
    trainLogLik: fit.totalLogLik, trainAvgLogLik: fit.finalAvgLogLik,
  },
  baselines: {
    iidPoissonMean: mean, seasonalBuckets: bucketMeans.size, seasonalFallbackWindows: seasonalFallbacks,
  },
  results: {
    testWindows: testCounts.length,
    meanLogLikHmm: meanHmm, meanLogLikIid: meanIid, meanLogLikSeasonal: meanSeasonal,
    hmmMinusIid: meanHmm - meanIid, hmmMinusSeasonal: meanHmm - meanSeasonal,
    hmmBeatsIid: meanHmm > meanIid, hmmBeatsSeasonal: meanHmm > meanSeasonal,
  },
  perWindow: { hmmLL: Array.from(hmmLL), iidLL: Array.from(iidLL), seasonalLL: Array.from(seasonalLL) },
  decision: {
    q1Valid: Number.isFinite(meanHmm) && fit.lambdas.every(Number.isFinite) && Number.isFinite(fit.totalLogLik),
    q2HmmBeatsBoth: meanHmm > meanIid && meanHmm > meanSeasonal,
    h44Supported: meanHmm > meanIid && meanHmm > meanSeasonal,
  },
  timing: { clock: 'node:perf_hooks performance.now', elapsedMs, budgetMs: 120000, withinBudget: elapsedMs <= 120000 },
};
const text = JSON.stringify(evidence, null, 2) + '\n';
const sha = createHash('sha256').update(text).digest('hex');
writeFileSync(join(EVIDENCE_DIR, 'p44-taxi-fidelity-evidence.json'), text, 'utf8');
writeFileSync(join(EVIDENCE_DIR, 'p44-taxi-fidelity-evidence.sha256'), `${sha}  p44-taxi-fidelity-evidence.json\n`, 'utf8');
console.log(JSON.stringify({ data: evidence.data, trainStats: evidence.trainStats,
  model: { lambdas: fit.lambdas, diagonal: fit.T.map((r, i) => r[i]), converged: fit.converged, iterations: fit.iterations,
    trainLogLik: fit.totalLogLik, trainAvgLogLik: fit.finalAvgLogLik, fitMs },
  baselines: evidence.baselines, results: evidence.results, decision: evidence.decision, timing: evidence.timing, evidenceSha256: sha }, null, 2));
