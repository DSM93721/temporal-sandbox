#!/usr/bin/env node
// PILOT-046: dynamic conditional negative-binomial AR(1) on NYC taxi counts.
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
const lines = dataText.trim().split(/\r?\n/).slice(1);
const rows = lines.map((line) => {
  const [timestamp, value] = line.split(',');
  return { timestamp, value: Number(value) };
});
if (rows.length !== 10320) throw new Error('unexpected row count');
const nTrain = 7224;
const train = rows.slice(0, nTrain), test = rows.slice(nTrain);
if ([...train, ...test].some((r) => !Number.isInteger(r.value))) throw new Error('non-count value');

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
function bucket(ts) {
  const d = new Date(ts.replace(' ', 'T') + 'Z');
  return d.getUTCDay() * 48 + d.getUTCHours() * 2 + Math.floor(d.getUTCMinutes() / 30);
}
function nbLogPmf(x, mu, r) {
  return lgamma(x + r) - lgamma(r) - lgamma(x + 1) + r * Math.log(r / (r + mu)) + x * Math.log(mu / (r + mu));
}

const trainBucket = train.map((r) => bucket(r.timestamp));
const testBucket = test.map((r) => bucket(r.timestamp));
const yTrain = Float64Array.from(train, (r) => r.value);
const yTest = Float64Array.from(test, (r) => r.value);
const sums = new Float64Array(336), counts = new Uint32Array(336);
for (let t = 0; t < nTrain; t++) { sums[trainBucket[t]] += yTrain[t]; counts[trainBucket[t]]++; }
const muBucket = new Float64Array(336);
for (let b = 0; b < 336; b++) muBucket[b] = sums[b] / counts[b];
if (counts.some((n) => n === 0)) throw new Error('missing seasonal bucket');
const C = 100;
const eTrain = new Float64Array(nTrain);
for (let t = 0; t < nTrain; t++) eTrain[t] = Math.log((yTrain[t] + C) / (muBucket[trainBucket[t]] + C));

function meanLLFor(beta, phi, r, from) {
  let ll = 0;
  for (let t = from; t < nTrain; t++) {
    const pred = muBucket[trainBucket[t]] * Math.exp(beta + phi * eTrain[t - 1]);
    ll += nbLogPmf(yTrain[t], pred, r);
  }
  return ll;
}
const phis = [];
for (let i = 50; i <= 95; i++) phis.push(i / 100);
phis.push(0.96, 0.97, 0.98);
const betas = [-0.05, -0.025, 0, 0.025, 0.05];
const rs = [20, 30, 45, 65, 90, 120, 160, 220, 300, 420, 600, 850, 1200, 1700, 2400];
let best = null;
for (const beta of betas) for (const phi of phis) for (const r of rs) {
  const ll = meanLLFor(beta, phi, r, 336);
  if (!best || ll > best.ll) best = { beta, phi, r, ll };
}
if (!best) throw new Error('no fitted model');
const trainTotalLL = meanLLFor(best.beta, best.phi, best.r, 1);
const trainAvgLL = trainTotalLL / (nTrain - 1);

const testLL = new Float64Array(test.length);
const predMu = new Float64Array(test.length);
const z = new Float64Array(test.length);
let cover = 0, fallback = 0;
for (let t = 0; t < test.length; t++) {
  const b = testBucket[t];
  let muBase = muBucket[b];
  if (!Number.isFinite(muBase)) { muBase = 15359; fallback++; }
  const prevY = t === 0 ? yTrain.at(-1) : yTest[t - 1];
  const prevB = t === 0 ? trainBucket.at(-1) : testBucket[t - 1];
  const ePrev = Math.log((prevY + C) / (muBucket[prevB] + C));
  const mu = muBase * Math.exp(best.beta + best.phi * ePrev);
  predMu[t] = mu;
  testLL[t] = nbLogPmf(yTest[t], mu, best.r);
  z[t] = (yTest[t] - mu) / Math.sqrt(mu + mu * mu / best.r);
  if (Math.abs(z[t]) <= 1.645) cover++;
}
const meanLL = testLL.reduce((a, b) => a + b, 0) / testLL.length;
let zMean = 0; for (const v of z) zMean += v; zMean /= z.length;
let vsum = 0, cov = 0;
for (let t = 0; t < z.length; t++) {
  vsum += (z[t] - zMean) ** 2;
  if (t + 1 < z.length) cov += (z[t] - zMean) * (z[t + 1] - zMean);
}
const acf1 = cov / vsum;
function halfStats(lo, hi) {
  let ll = 0, cv = 0;
  for (let t = lo; t < hi; t++) { ll += testLL[t]; if (Math.abs(z[t]) <= 1.645) cv++; }
  return { from: lo, to: hi, meanLL: ll / (hi - lo), coverage: cv / (hi - lo) };
}
function nbLowerTailP(x, mu, r) {
  let logp = r * Math.log(r / (r + mu));
  let sum = 0;
  for (let j = 0; j <= x; j++) {
    sum += Math.exp(logp);
    if (j < x) logp += Math.log(j + r) - Math.log(j + 1) + Math.log(mu / (r + mu));
  }
  return Math.min(1, sum);
}
const tailFlags = [];
for (let t = 0; t < test.length; t++) {
  if (z[t] < -2.5) {
    const pLower = nbLowerTailP(yTest[t], predMu[t], best.r);
    if (pLower < 0.001) tailFlags.push({ index: t, timestamp: test[t].timestamp, y: yTest[t], mu: predMu[t], z: z[t], lowerTailP: pLower });
  }
}

const p45Text = readFileSync(join(EVIDENCE_DIR, 'p45-taxi-nb-evidence.json'), 'utf8');
const p45Sha = createHash('sha256').update(p45Text).digest('hex');
const p45 = JSON.parse(p45Text);
const p45MeanLL = p45.comparison.p45NbMeanLogLik;
const p45Cov = p45.diagnostics.normalApprox90Coverage;
const p45Acf = p45.diagnostics.residualLag1Acf;
const minLL = Math.min(...testLL);
const elapsedMs = performance.now() - started;
const decision = {
  q1Valid: Number.isFinite(meanLL) && Number.isFinite(best.r) && best.r > 0 && testLL.every(Number.isFinite),
  q2MeanLL: meanLL >= p45MeanLL + 1,
  q3Calibration: (cover / test.length) >= 0.85 && (cover / test.length) <= 0.95,
  q4Acf: acf1 <= 0.5 * p45Acf,
};
const evidence = {
  pilot: 'PILOT-046-taxi-dynamic-nb', generated_at_utc: new Date().toISOString(),
  prereg: 'PILOT-046-taxi-dynamic-nb.md', data: {
    sourceUrl: SOURCE_URL, localPath: 'research-temporal-sandbox/data/nyc_taxi_NAB.csv', sha256: dataSha,
    rows: rows.length, trainRows: nTrain, testRows: test.length,
    trainEnd: train.at(-1).timestamp, testStart: test[0].timestamp, testEnd: test.at(-1).timestamp,
  },
  model: {
    family: 'seasonal mean mu_b times exp(beta + phi * log((y_{t-1}+C)/(mu_b(t-1)+C))); NB2 dispersion r',
    C, muBuckets: 336, fitted: best, trainTotalLogLik: trainTotalLL, trainAvgLogLikFromT1: trainAvgLL,
    selection: { burnIn: 336, betas, phiMin: 0.5, phiMax: 0.98, phiStepBase: 0.01, rs },
  },
  comparison: {
    p45EvidenceSha256: p45Sha, p45MeanLogLik: p45MeanLL, p46MeanLogLik: meanLL, p46MinusP45: meanLL - p45MeanLL,
    thresholdMeanLogLik: p45MeanLL + 1, p45Coverage: p45Cov, p45Acf1: p45Acf, thresholdAcf1: 0.5 * p45Acf,
  },
  diagnostics: {
    fallbackWindows: fallback, coverage90: cover / test.length, residualMean: zMean, residualLag1Acf: acf1,
    halves: [halfStats(0, Math.floor(test.length / 2)), halfStats(Math.floor(test.length / 2), test.length)],
    lowerTailPBelow001Count: tailFlags.length, lowerTailPBelow001Windows: tailFlags,
    minWindowLogLik: minLL,
  },
  perWindow: { logLik: Array.from(testLL), predictedMean: Array.from(predMu), z: Array.from(z) },
  decision: { ...decision, h46Pass: Object.values(decision).every(Boolean) },
  timing: { clock: 'node:perf_hooks performance.now', elapsedMs, budgetMs: 120000, withinBudget: elapsedMs <= 120000 },
};
const text = JSON.stringify(evidence, null, 2) + '\n';
const sha = createHash('sha256').update(text).digest('hex');
writeFileSync(join(EVIDENCE_DIR, 'p46-taxi-dynamic-nb-evidence.json'), text, 'utf8');
writeFileSync(join(EVIDENCE_DIR, 'p46-taxi-dynamic-nb-evidence.sha256'), `${sha}  p46-taxi-dynamic-nb-evidence.json\n`, 'utf8');
console.log(JSON.stringify({ data: evidence.data, model: evidence.model, comparison: evidence.comparison,
  diagnostics: { ...evidence.diagnostics, lowerTailPBelow001Windows: undefined },
  decision: evidence.decision, timing: evidence.timing, evidenceSha256: sha }, null, 2));
