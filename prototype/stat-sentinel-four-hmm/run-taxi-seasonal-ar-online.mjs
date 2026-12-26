#!/usr/bin/env node
// PILOT-047: seasonal-lag NB conditional mean with online variance calibration.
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
const nTrain = 7224, W = 168, C = 100;
const train = rows.slice(0, nTrain), test = rows.slice(nTrain);
if ([...train, ...test].some((r) => !Number.isInteger(r.value))) throw new Error('non-count value');
const yTrain = Float64Array.from(train, (r) => r.value);
const yTest = Float64Array.from(test, (r) => r.value);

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
const allBucket = [...trainBucket, ...testBucket];
const sums = new Float64Array(336), counts = new Uint32Array(336);
for (let t = 0; t < nTrain; t++) { sums[trainBucket[t]] += yTrain[t]; counts[trainBucket[t]]++; }
const muBucket = new Float64Array(336);
for (let b = 0; b < 336; b++) muBucket[b] = sums[b] / counts[b];
if (counts.some((n) => n === 0)) throw new Error('missing seasonal bucket');
const eTrain = new Float64Array(nTrain), eTest = new Float64Array(test.length);
for (let t = 0; t < nTrain; t++) eTrain[t] = Math.log((yTrain[t] + C) / (muBucket[trainBucket[t]] + C));
for (let t = 0; t < test.length; t++) eTest[t] = Math.log((yTest[t] + C) / (muBucket[testBucket[t]] + C));
const eAll = new Float64Array(nTrain + test.length);
eAll.set(eTrain, 0); eAll.set(eTest, nTrain);

const lags = [1, 2, 48, 336];
const rs = [30, 45, 65, 90, 120, 160, 220, 300, 420, 600, 850, 1200, 1700, 2400];
const gammaConst = new Map();
for (const r of rs) {
  let s0 = 0;
  for (let t = 336; t < nTrain; t++) s0 += lgamma(yTrain[t] + r) - lgamma(r) - lgamma(yTrain[t] + 1);
  gammaConst.set(r, s0);
}
function conditionalLL(betas, r) {
  let sum = gammaConst.get(r);
  const lr = Math.log(r);
  for (let t = 336; t < nTrain; t++) {
    let z = 0;
    for (let k = 0; k < lags.length; k++) z += betas[k] * eTrain[t - lags[k]];
    const mu = muBucket[trainBucket[t]] * Math.exp(z);
    sum += r * lr - r * Math.log(r + mu) + yTrain[t] * Math.log(mu / (r + mu));
  }
  return sum;
}
let best = null;
for (const r0 of rs) {
  let betas = [0.5, 0, 0, 0];
  for (let pass = 0; pass < 5; pass++) {
    for (let k = 0; k < lags.length; k++) {
      let lo = -0.5, hi = 1.0;
      for (let it = 0; it < 20; it++) {
        const a = lo + (hi - lo) / 3, b = hi - (hi - lo) / 3;
        const ba = [...betas], bb = [...betas]; ba[k] = a; bb[k] = b;
        if (conditionalLL(ba, r0) < conditionalLL(bb, r0)) lo = a; else hi = b;
      }
      betas[k] = (lo + hi) / 2;
    }
  }
  const ll = conditionalLL(betas, r0);
  if (!best || ll > best.ll) best = { r0, betas, ll };
}
if (!best) throw new Error('no fitted model');
const fitted = best;

function muAt(globalT) {
  let z = 0;
  for (let k = 0; k < lags.length; k++) z += fitted.betas[k] * eAll[globalT - lags[k]];
  return muBucket[allBucket[globalT]] * Math.exp(z);
}

// Seed the rolling standardized residuals from the end of training only.
const rollingZ = [];
for (let t = nTrain - W; t < nTrain; t++) {
  const mu = muAt(t);
  const sd = Math.sqrt(mu + mu * mu / fitted.r0);
  rollingZ.push((yTrain[t] - mu) / sd);
}
const testLL = new Float64Array(test.length), predMu = new Float64Array(test.length);
const z = new Float64Array(test.length), rtArr = new Float64Array(test.length), scaleArr = new Float64Array(test.length);
let cover = 0;
for (let t = 0; t < test.length; t++) {
  const sorted = rollingZ.map(Math.abs).sort((a, b) => a - b);
  const q = sorted[Math.min(W - 1, Math.floor(0.9 * W))];
  const scale = Math.min(2.0, Math.max(1.0, q / 1.645));
  const mu = muAt(nTrain + t);
  const v0 = mu + mu * mu / fitted.r0;
  const vt = v0 * scale * scale;
  let rt = vt > mu ? mu * mu / (vt - mu) : 1e6;
  rt = Math.min(1e6, Math.max(20, rt));
  testLL[t] = nbLogPmf(yTest[t], mu, rt);
  z[t] = (yTest[t] - mu) / Math.sqrt(mu + mu * mu / rt);
  // The rolling calibration window uses the pre-calibration V0 residual, per prereg.
  const zBase = (yTest[t] - mu) / Math.sqrt(v0);
  predMu[t] = mu; rtArr[t] = rt; scaleArr[t] = scale;
  if (Math.abs(z[t]) <= 1.645) cover++;
  rollingZ.push(zBase);
  if (rollingZ.length > W) rollingZ.shift();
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
  let logp = r * Math.log(r / (r + mu)), sum = 0;
  for (let j = 0; j <= x; j++) {
    sum += Math.exp(logp);
    if (j < x) logp += Math.log(j + r) - Math.log(j + 1) + Math.log(mu / (r + mu));
  }
  return Math.min(1, sum);
}
const tailFlags = [];
for (let t = 0; t < test.length; t++) {
  if (z[t] < -2.5) {
    const pLower = nbLowerTailP(yTest[t], predMu[t], rtArr[t]);
    if (pLower < 0.001) tailFlags.push({ index: t, timestamp: test[t].timestamp, y: yTest[t], mu: predMu[t], r: rtArr[t], z: z[t], lowerTailP: pLower });
  }
}

const p45Text = readFileSync(join(EVIDENCE_DIR, 'p45-taxi-nb-evidence.json'), 'utf8');
const p46Text = readFileSync(join(EVIDENCE_DIR, 'p46-taxi-dynamic-nb-evidence.json'), 'utf8');
const p45 = JSON.parse(p45Text), p46 = JSON.parse(p46Text);
const p45MeanLL = p45.comparison.p45NbMeanLogLik;
const p45Acf = p45.diagnostics.residualLag1Acf;
const threshold = { meanLL: p45MeanLL + 1, coverageLo: 0.85, coverageHi: 0.95, acf1: 0.5 * p45Acf };
const decision = {
  q1Valid: Number.isFinite(meanLL) && Number.isFinite(fitted.r0) && fitted.r0 > 0 && testLL.every(Number.isFinite),
  q2MeanLL: meanLL >= threshold.meanLL,
  q3Calibration: cover / test.length >= threshold.coverageLo && cover / test.length <= threshold.coverageHi,
  q4Acf: acf1 <= threshold.acf1,
};
const elapsedMs = performance.now() - started;
const evidence = {
  pilot: 'PILOT-047-taxi-seasonal-ar-online', generated_at_utc: new Date().toISOString(),
  prereg: 'PILOT-047-taxi-seasonal-ar-online-cal.md',
  data: { sourceUrl: SOURCE_URL, localPath: 'research-temporal-sandbox/data/nyc_taxi_NAB.csv', sha256: dataSha,
    rows: rows.length, trainRows: nTrain, testRows: test.length, trainEnd: train.at(-1).timestamp, testStart: test[0].timestamp, testEnd: test.at(-1).timestamp },
  model: {
    family: 'seasonal mean mu_b times exp(sum_j beta_j e_{t-lag_j}); NB2 with online scaled dispersion',
    C, lags, fitted, trainConditionalLogLikFrom336: fitted.ll,
    search: { rs, initBetas: [0.5, 0, 0, 0], passes: 5, ternaryIterations: 20, bounds: [-0.5, 1.0] },
    online: { W, targetQuantile: 0.9, z90: 1.645, scaleClip: [1, 2], rClip: [20, 1e6],
      scaleMin: Math.min(...scaleArr), scaleMax: Math.max(...scaleArr), scaleMean: scaleArr.reduce((a, b) => a + b, 0) / scaleArr.length,
      rMin: Math.min(...rtArr), rMax: Math.max(...rtArr), rMean: rtArr.reduce((a, b) => a + b, 0) / rtArr.length },
  },
  comparison: { p45MeanLogLik: p45MeanLL, p46MeanLogLik: p46.comparison.p46MeanLogLik,
    p47MeanLogLik: meanLL, p47MinusP45: meanLL - p45MeanLL, p47MinusP46: meanLL - p46.comparison.p46MeanLogLik,
    p45Coverage: p45.diagnostics.normalApprox90Coverage, p46Coverage: p46.diagnostics.coverage90,
    p47Coverage: cover / test.length, p45Acf1: p45Acf, p46Acf1: p46.diagnostics.residualLag1Acf, p47Acf1: acf1, thresholds: threshold },
  diagnostics: { coverage90: cover / test.length, residualMean: zMean, residualLag1Acf: acf1,
    halves: [halfStats(0, Math.floor(test.length / 2)), halfStats(Math.floor(test.length / 2), test.length)],
    lowerTailPBelow001Count: tailFlags.length, lowerTailPBelow001Windows: tailFlags,
    minWindowLogLik: Math.min(...testLL), fallbackWindows: 0 },
  perWindow: { logLik: Array.from(testLL), predictedMean: Array.from(predMu), z: Array.from(z), r: Array.from(rtArr), scale: Array.from(scaleArr) },
  decision: { ...decision, h47Pass: Object.values(decision).every(Boolean) },
  timing: { clock: 'node:perf_hooks performance.now', elapsedMs, budgetMs: 120000, withinBudget: elapsedMs <= 120000 },
};
const text = JSON.stringify(evidence, null, 2) + '\n';
const sha = createHash('sha256').update(text).digest('hex');
writeFileSync(join(EVIDENCE_DIR, 'p47-taxi-seasonal-ar-online-evidence.json'), text, 'utf8');
writeFileSync(join(EVIDENCE_DIR, 'p47-taxi-seasonal-ar-online-evidence.sha256'), `${sha}  p47-taxi-seasonal-ar-online-evidence.json\n`, 'utf8');
console.log(JSON.stringify({ data: evidence.data, model: evidence.model, comparison: evidence.comparison,
  diagnostics: { ...evidence.diagnostics, lowerTailPBelow001Windows: undefined }, decision: evidence.decision,
  timing: evidence.timing, evidenceSha256: sha }, null, 2));
