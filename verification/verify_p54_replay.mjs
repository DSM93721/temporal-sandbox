#!/usr/bin/env node
// H58: apply the frozen PILOT-054 detector to the official TSB-AD-U NAB_id_6
// NYC taxi series.  Only the input series and the split are changed:
//   * series: TSB-AD-U official CSV values + labels (10319 points, dropped
//     first local point 10844), timestamps aligned to the local NAB taxi file;
//   * split: official filename prefix `tr_2579` (first 2579 points train,
//     remaining 7740 points test).
// All P54 model constants are kept unchanged: lags [1,2,48,336], C=1,
// lambda=.5, floor=.05, rGrid [.5..256], bGrid [-.05,0,.05],
// coordinate passes=4 / ternary iterations=15, W=168, z90=1.645, scale in
// [1,2], r_t in [.1,1e6], alert p<3e-5 and |z|>1.5.
// The only P54 adaptation is replacing five-minute->30-minute Twitter
// aggregation with the already-30-minute taxi rows.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const OUT = join(HERE, 'verify-p54-replay-out');
mkdirSync(OUT, { recursive: true });
const started = performance.now();

const TSB_CSV = join(ROOT, 'data', 'external', 'TSB-AD-U',
  '006_NAB_id_6_Traffic_tr_2579_1st_5839.csv');
const TAXI_CSV = join(ROOT, 'data', 'nyc_taxi_NAB.csv');
const TSB_TEXT = readFileSync(TSB_CSV, 'utf8');
const TAXI_TEXT = readFileSync(TAXI_CSV, 'utf8');
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

function parseTime(s) { return Date.parse(s.replace(' ', 'T') + 'Z'); }
const taxiLines = TAXI_TEXT.trim().split(/\r?\n/).slice(1);
const taxiRows = taxiLines.map((line) => {
  const [timestamp, value] = line.split(',');
  return { timestamp, value: Number(value), ms: parseTime(timestamp) };
});
if (taxiRows.length !== 10320) throw new Error(`taxi rows=${taxiRows.length}, expected 10320`);

const tsbLines = TSB_TEXT.trim().split(/\r?\n/).slice(1);
const tsbRows = tsbLines.map((line) => {
  const [data, label] = line.split(',');
  return { value: Number(data), label: Number(label) };
});
if (tsbRows.length !== 10319) throw new Error(`tsb rows=${tsbRows.length}, expected 10319`);
for (let i = 0; i < tsbRows.length; i++) {
  if (tsbRows[i].value !== taxiRows[i + 1].value) {
    throw new Error(`TSB/local value mismatch at tsb index ${i}`);
  }
}
// TSB-AD dropped the first NAB point (10844) and retained the rest.
const rows = tsbRows.map((r, i) => ({
  value: r.value, label: r.label, timestamp: taxiRows[i + 1].timestamp,
  ms: taxiRows[i + 1].ms,
}));
for (let i = 1; i < rows.length; i++) {
  if (rows[i].ms - rows[i - 1].ms !== 1800000) throw new Error(`non-30min gap at ${i}`);
}

const cut = 2579;
const train = rows.slice(0, cut), test = rows.slice(cut);
if (train.some((r) => r.label !== 0)) throw new Error('labeled anomaly in train prefix');

const COF = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
  -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
function lgamma(x) {
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lgamma(1 - x);
  x -= 1; let a = COF[0]; const t = x + 7.5;
  for (let i = 1; i < COF.length; i++) a += COF[i] / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}
function nbLogPmf(x, mu, r) {
  return lgamma(x + r) - lgamma(r) - lgamma(x + 1) + r * Math.log(r / (r + mu)) + x * Math.log(mu / (r + mu));
}
function lowerTail(x, mu, r) {
  let logp = r * Math.log(r / (r + mu)), sum = 0;
  for (let j = 0; j <= x; j++) {
    sum += Math.exp(logp);
    if (j < x) logp += Math.log(j + r) - Math.log(j + 1) + Math.log(mu / (r + mu));
  }
  return Math.min(1, sum);
}
function upperTail(x, mu, r) {
  let logp = nbLogPmf(x, mu, r), sum = 0;
  for (let j = x; j < 1e7; j++) {
    const term = Math.exp(logp); sum += term;
    if (term < 1e-16 && sum > 0) break;
    logp += Math.log(j + r) - Math.log(j + 1) + Math.log(mu / (r + mu));
    if (logp < -80 && sum > 0) break;
    if (logp < -745 && sum === 0) return 0;
  }
  return Math.min(1, sum);
}

const day = (r) => new Date(r.ms).getUTCDay();
const hh = (r) => { const d = new Date(r.ms); return d.getUTCHours() * 2 + Math.floor(d.getUTCMinutes() / 30); };
const bucket = (r) => day(r) * 48 + hh(r);

const bucketSum = new Float64Array(336), bucketCnt = new Uint32Array(336);
const hhSum = new Float64Array(48), hhCnt = new Uint32Array(48);
let globalSum = 0;
for (const x of train) {
  bucketSum[bucket(x)] += x.value; bucketCnt[bucket(x)]++;
  hhSum[hh(x)] += x.value; hhCnt[hh(x)]++; globalSum += x.value;
}
const globalMean = globalSum / train.length;
const hhMean = Array.from({ length: 48 }, (_, h) => hhCnt[h] ? hhSum[h] / hhCnt[h] : globalMean);
let missingBuckets = 0, missingHalfHours = 0;
const muBucket = new Float64Array(336);
for (let d = 0; d < 7; d++) for (let h = 0; h < 48; h++) {
  const b = d * 48 + h;
  if (!hhCnt[h]) missingHalfHours++;
  if (!bucketCnt[b]) missingBuckets++;
  const raw = bucketCnt[b] ? bucketSum[b] / bucketCnt[b] : hhMean[h];
  muBucket[b] = Math.max(0.05, 0.5 * raw + 0.5 * hhMean[h]);
}
const eAll = rows.map((x) => Math.log((x.value + 1) / (muBucket[bucket(x)] + 1)));
const lags = [1, 2, 48, 336];
const fitIndices = [];
for (let i = 336; i < cut; i++) {
  if (lags.every((lag) => rows[i - lag].label === 0) && rows[i].label === 0) fitIndices.push(i);
}
if (fitIndices.length < 300) throw new Error(`too few conditional fit windows ${fitIndices.length}`);
function arMean(betas, b, i) {
  let z = b; for (let k = 0; k < lags.length; k++) z += betas[k] * eAll[i - lags[k]];
  return muBucket[bucket(rows[i])] * Math.exp(z);
}
function condLL(betas, b, r) {
  let sum = 0; for (const i of fitIndices) sum += nbLogPmf(rows[i].value, arMean(betas, b, i), r);
  return sum;
}
const rGrid = [0.5, 1, 2, 4, 8, 16, 32, 64, 128, 256];
const bGrid = [-0.05, 0, 0.05];
let fit = null;
for (const b of bGrid) for (const r of rGrid) {
  let betas = [0.3, 0, 0, 0];
  for (let pass = 0; pass < 4; pass++) for (let k = 0; k < lags.length; k++) {
    let lo = -0.5, hi = 0.95;
    for (let it = 0; it < 15; it++) {
      const a = lo + (hi - lo) / 3, c = hi - (hi - lo) / 3;
      const ba = [...betas], bc = [...betas]; ba[k] = a; bc[k] = c;
      if (condLL(ba, b, r) < condLL(bc, b, r)) lo = a; else hi = c;
    }
    betas[k] = (lo + hi) / 2;
  }
  const ll = condLL(betas, b, r);
  if (!fit || ll > fit.ll) fit = { r, b, betas, ll };
}
const workFit = fit;
const rHat = workFit.r;
const W = 168, z90 = 1.645;
const rollingZ = [];
const seedIndices = fitIndices.slice(-W);
for (const i of seedIndices) {
  const mu = arMean(workFit.betas, workFit.b, i);
  rollingZ.push((rows[i].value - mu) / Math.sqrt(mu + mu * mu / rHat));
}

const events = [];
let evStart = null;
for (let i = 0; i < rows.length; i++) {
  if (rows[i].label && evStart === null) evStart = i;
  if (!rows[i].label && evStart !== null) {
    events.push({ start: evStart, end: i - 1, length: i - evStart });
    evStart = null;
  }
}
if (evStart !== null) events.push({ start: evStart, end: rows.length - 1, length: rows.length - evStart });
for (const e of events) {
  if (e.end < cut) throw new Error(`event entirely in train: ${JSON.stringify(e)}`);
  e.start = Math.max(e.start, cut);
  e.startTimestamp = rows[e.start].timestamp;
  e.endTimestamp = rows[e.end].timestamp;
}

let scaleMin = Infinity, scaleMax = -Infinity, scaleSum = 0;
let rtMin = Infinity, rtMax = -Infinity, rtSum = 0;
const testPoints = [];
const alerts = [];
let windowsInLabels = 0, windowsOutside = 0, tpAlerts = 0, fpAlerts = 0;
for (let ti = 0; ti < test.length; ti++) {
  const x = test[ti], idx = cut + ti;
  const ev = events.find((e) => idx >= e.start && idx <= e.end) || null;
  if (ev) windowsInLabels++; else windowsOutside++;
  const sorted = rollingZ.map(Math.abs).sort((a, b) => a - b);
  const q = sorted[Math.min(sorted.length - 1, Math.floor(0.9 * sorted.length))];
  const scale = Math.min(2, Math.max(1, q / z90));
  const mu = arMean(workFit.betas, workFit.b, idx);
  const v0 = mu + mu * mu / rHat;
  const vt = v0 * scale * scale;
  let r = vt > mu ? mu * mu / (vt - mu) : 1e6;
  r = Math.min(1e6, Math.max(0.1, r));
  scaleMin = Math.min(scaleMin, scale); scaleMax = Math.max(scaleMax, scale); scaleSum += scale;
  rtMin = Math.min(rtMin, r); rtMax = Math.max(rtMax, r); rtSum += r;
  const zBase = (x.value - mu) / Math.sqrt(v0);
  const z = (x.value - mu) / Math.sqrt(mu + mu * mu / r);
  // Exact one-sided NB2 tail on the observed side, computed for the whole
  // test segment so VUS-PR has a dense ranking score; alarm decisions keep
  // P54's |z|>1.5 pre-filter and p<3e-5 threshold unchanged.
  let p;
  if (z < 0) p = lowerTail(x.value, mu, r);
  else if (z > 0) p = upperTail(x.value, mu, r);
  else p = 1;
  p = Math.max(Number.MIN_VALUE, Math.min(1, p));
  const alert = Math.abs(z) > 1.5 && p < 0.00003;
  const point = {
    test_index: ti, series_index: idx, timestamp: x.timestamp, value: x.value,
    label: x.label, mu, r, z, p, score: -Math.log10(p),
    alert, inside_event: ev ? events.indexOf(ev) : null,
  };
  testPoints.push(point);
  if (alert) {
    alerts.push(point);
    if (ev) tpAlerts++; else fpAlerts++;
  }
  rollingZ.push(zBase); if (rollingZ.length > W) rollingZ.shift();
}
for (const e of events) {
  const inside = alerts.filter((a) => a.inside_event === events.indexOf(e));
  const first = inside[0] || null;
  e.detected = inside.length > 0;
  e.alertCount = inside.length;
  e.firstAlert = first ? first.timestamp : null;
  e.delayWindows = first ? first.series_index - e.start : null;
}

const elapsedMs = performance.now() - started;
const evidence = {
  pilot: 'H58-P54-on-TSBAD-NAB_id_6',
  generated_at_utc: new Date().toISOString(),
  source: {
    tsbCsv: 'data/external/TSB-AD-U/006_NAB_id_6_Traffic_tr_2579_1st_5839.csv',
    tsbCsvSha256: sha256(TSB_TEXT),
    taxiCsv: 'data/nyc_taxi_NAB.csv',
    taxiCsvSha256: sha256(TAXI_TEXT),
    alignment: 'TSB rows == local taxi rows[1:], first local point (10844) dropped; timestamps from local rows[1:]',
  },
  design: {
    model: 'frozen PILOT-054 (only input series/split changed)',
    inputCadenceSeconds: 1800, aggregation: 'none (taxi already 30-min)',
    split: { trainRows: cut, testRows: test.length, basis: 'filename tr_2579' },
    lags, C: 1, shrinkLambda: 0.5, muFloor: 0.05,
    rGrid, bGrid, coordinatePasses: 4, coordinateTernaryIterations: 15,
    alertRule: { twoSided: true, pThreshold: 0.00003, computeOnlyAbsZOver: 1.5 },
    online: { W, z90, scaleClip: [1, 2], rClip: [0.1, 1e6], residualForRolling: 'base V0 z' },
  },
  fit: {
    rHat, fitB: workFit.b, fitBetas: workFit.betas, conditionalFitWindows: fitIndices.length,
    trainConditionalLogLik: workFit.ll,
  },
  seasonal: {
    missingBuckets, missingHalfHours, muMin: Math.min(...muBucket), muMax: Math.max(...muBucket),
  },
  online: {
    scaleMin, scaleMax, scaleMean: scaleSum / test.length,
    rMin: rtMin, rMax: rtMax, rMean: rtSum / test.length, seedWindows: seedIndices.length,
  },
  summary: {
    testWindows: test.length, windowsInLabels, windowsOutside,
    alertsCount: alerts.length, tpAlerts, fpAlerts,
    outsideAlertRate: fpAlerts / windowsOutside,
    precision: alerts.length ? tpAlerts / alerts.length : null,
    events: events.map((e) => ({ ...e })), detectedEvents: events.filter((e) => e.detected).length,
    medianDelayWindows: null,
  },
  timing: { clock: 'node:perf_hooks performance.now', elapsedMs, budgetMs: 1800000, withinBudget: elapsedMs <= 1800000 },
  testPoints,
};
const delays = events.filter((e) => e.detected).map((e) => e.delayWindows).sort((a, b) => a - b);
evidence.summary.medianDelayWindows = delays.length ? (delays.length % 2 ? delays[(delays.length - 1) / 2] : (delays[delays.length / 2 - 1] + delays[delays.length / 2]) / 2) : null;

const outPath = join(OUT, 'p54-taxi.json');
const text = JSON.stringify(evidence, null, 2) + '\n';
writeFileSync(outPath, text, 'utf8');
const csvHeader = 'test_index,series_index,timestamp,value,label,mu,r,z,p,score,alert,inside_event';
const csvBody = testPoints.map((q) => [q.test_index, q.series_index, q.timestamp, q.value, q.label,
  q.mu, q.r, q.z, q.p, q.score, q.alert ? 1 : 0, q.inside_event === null ? '' : q.inside_event].join(',')).join('\n');
writeFileSync(join(OUT, 'p54-taxi-test-scores.csv'), csvHeader + '\n' + csvBody + '\n', 'utf8');
const sha = sha256(text);
writeFileSync(join(OUT, 'p54-taxi.json.sha256'), `${sha}  p54-taxi.json\n`, 'utf8');
console.log(JSON.stringify({
  summary: evidence.summary, fit: evidence.fit, seasonal: evidence.seasonal,
  online: evidence.online, timing: evidence.timing, evidenceSha256: sha,
  outPath,
}, null, 2));
