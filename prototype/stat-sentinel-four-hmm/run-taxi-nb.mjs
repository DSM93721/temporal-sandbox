#!/usr/bin/env node
// PILOT-045: seasonal negative-binomial baseline on the same public NYC taxi counts as P44.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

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
if (train.some((r) => !Number.isInteger(r.value)) || test.some((r) => !Number.isInteger(r.value))) throw new Error('non-count value');

// Lanczos log-gamma; checked below against known integer values.
const COF = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
  -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
function lgamma(x) {
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lgamma(1 - x);
  x -= 1;
  let a = COF[0];
  const t = x + 7.5;
  for (let i = 1; i < COF.length; i++) a += COF[i] / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}
if (Math.abs(lgamma(5) - Math.log(24)) > 1e-12) throw new Error('lgamma check failed');
const logFact = new Float64Array(Math.max(...rows.map((r) => r.value)) + 1);
for (let i = 2; i < logFact.length; i++) logFact[i] = logFact[i - 1] + Math.log(i);

function bucket(ts) {
  const d = new Date(ts.replace(' ', 'T') + 'Z');
  const hour = d.getUTCHours(), minute = d.getUTCMinutes();
  return `${d.getUTCDay()}-${hour * 2 + Math.floor(minute / 30)}`;
}
function nbLogPmf(x, mu, r) {
  return lgamma(x + r) - lgamma(r) - logFact[x] + r * Math.log(r / (r + mu)) + x * Math.log(mu / (r + mu));
}
const sums = new Map(), counts = new Map();
for (const r of train) {
  const b = bucket(r.timestamp);
  sums.set(b, (sums.get(b) ?? 0) + r.value);
  counts.set(b, (counts.get(b) ?? 0) + 1);
}
const means = new Map([...sums].map(([b, s]) => [b, s / counts.get(b)]));
if (means.size !== 336) throw new Error(`expected 336 buckets, got ${means.size}`);
const trainBucket = train.map((r) => bucket(r.timestamp));
const globalTrainMean = train.reduce((a, r) => a + r.value, 0) / train.length;
let bestR = null, bestTrainLL = -Infinity, bestGridIndex = -1;
const gridMin = Math.log(0.05), gridMax = Math.log(1000), gridN = 1200;
const grid = [];
for (let i = 0; i < gridN; i++) {
  const r = Math.exp(gridMin + (gridMax - gridMin) * i / (gridN - 1));
  let ll = 0;
  for (let t = 0; t < train.length; t++) ll += nbLogPmf(train[t].value, means.get(trainBucket[t]), r);
  grid.push(ll);
  if (ll > bestTrainLL) { bestTrainLL = ll; bestR = r; bestGridIndex = i; }
}
// golden-section refinement on the bracketing log-r interval
let lo = Math.exp(gridMin + (gridMax - gridMin) * Math.max(0, bestGridIndex - 1) / (gridN - 1));
let hi = Math.exp(gridMin + (gridMax - gridMin) * Math.min(gridN - 1, bestGridIndex + 1) / (gridN - 1));
function trainLL(r) { let ll = 0; for (let t = 0; t < train.length; t++) ll += nbLogPmf(train[t].value, means.get(trainBucket[t]), r); return ll; }
for (let it = 0; it < 60; it++) {
  const m1 = lo + (hi - lo) / 3, m2 = hi - (hi - lo) / 3;
  if (trainLL(m1) < trainLL(m2)) lo = m1; else hi = m2;
}
const rHat = (lo + hi) / 2;
bestTrainLL = trainLL(rHat);
const trainAvg = bestTrainLL / train.length;

const testLL = new Float64Array(test.length);
const meansTest = new Float64Array(test.length);
const z = new Float64Array(test.length);
let cover = 0, fallback = 0;
for (let t = 0; t < test.length; t++) {
  const b = bucket(test[t].timestamp);
  let mu = means.get(b);
  if (mu === undefined) { mu = globalTrainMean; fallback++; }
  meansTest[t] = mu;
  testLL[t] = nbLogPmf(test[t].value, mu, rHat);
  const variance = mu + mu * mu / rHat;
  z[t] = (test[t].value - mu) / Math.sqrt(variance);
  if (Math.abs(z[t]) <= 1.645) cover++;
}
let zm = 0; for (const x of z) zm += x; zm /= z.length;
let cov = 0, vsum = 0;
for (let t = 0; t < z.length; t++) { vsum += (z[t] - zm) ** 2; if (t + 1 < z.length) cov += (z[t] - zm) * (z[t + 1] - zm); }
const acf1 = cov / vsum;
const meanLLNB = testLL.reduce((a, b) => a + b, 0) / testLL.length;
const p44Text = readFileSync(join(EVIDENCE_DIR, 'p44-taxi-fidelity-evidence.json'), 'utf8');
const p44Sha = createHash('sha256').update(p44Text).digest('hex');
const p44 = JSON.parse(p44Text);
const meanLLHMM = p44.results.meanLogLikHmm;
const elapsedMs = performance.now() - started;
const evidence = {
  pilot: 'PILOT-045-real-taxi-negative-binomial', generated_at_utc: new Date().toISOString(),
  prereg: 'PILOT-045-real-taxi-negative-binomial.md',
  data: { sourceUrl: SOURCE_URL, localPath: 'research-temporal-sandbox/data/nyc_taxi_NAB.csv', sha256: dataSha,
    rows: rows.length, trainRows: nTrain, testRows: test.length, trainEnd: train.at(-1).timestamp, testStart: test[0].timestamp, testEnd: test.at(-1).timestamp },
  model: { family: 'weekday x half-hour mean + shared negative-binomial dispersion r', buckets: means.size,
    dispersionR: rHat, trainTotalLogLik: bestTrainLL, trainAvgLogLik: trainAvg, search: { gridMin, gridMax, gridN, goldenIterations: 60 } },
  comparison: { p44EvidenceSha256: p44Sha, p44HmmMeanLogLik: meanLLHMM, p45NbMeanLogLik: meanLLNB,
    nbMinusHmm: meanLLNB - meanLLHMM, thresholdDiffNats: 100, nbBeatsHmmBy100: meanLLNB - meanLLHMM >= 100 },
  diagnostics: { fallbackWindows: fallback, normalApprox90Coverage: cover / z.length,
    residualLag1Acf: acf1, residualMean: zm },
  perWindow: { nbLL: Array.from(testLL), means: Array.from(meansTest), standardizedResiduals: Array.from(z) },
  decision: { q1Valid: Number.isFinite(meanLLNB) && Number.isFinite(rHat) && rHat > 0,
    q2Pass: meanLLNB - meanLLHMM >= 100, h45Supported: meanLLNB - meanLLHMM >= 100 },
  timing: { clock: 'node:perf_hooks performance.now', elapsedMs, budgetMs: 120000, withinBudget: elapsedMs <= 120000 },
};
const text = JSON.stringify(evidence, null, 2) + '\n';
const sha = createHash('sha256').update(text).digest('hex');
writeFileSync(join(EVIDENCE_DIR, 'p45-taxi-nb-evidence.json'), text, 'utf8');
writeFileSync(join(EVIDENCE_DIR, 'p45-taxi-nb-evidence.sha256'), `${sha}  p45-taxi-nb-evidence.json\n`, 'utf8');
console.log(JSON.stringify({ data: evidence.data, model: evidence.model, comparison: evidence.comparison,
  diagnostics: evidence.diagnostics, decision: evidence.decision, timing: evidence.timing, evidenceSha256: sha }, null, 2));
