#!/usr/bin/env node
// PILOT-051: operating-point calibration of the P50 stable seasonal NB baseline.
// Explicitly a post-P50 development choice; needs fresh-data confirmation.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const EVIDENCE_DIR = join(HERE, 'evidence');
mkdirSync(EVIDENCE_DIR, { recursive: true });
const started = performance.now();
const dataPath = join(ROOT, 'data', 'nyc_taxi_NAB.csv');
const dataText = readFileSync(dataPath, 'utf8');
const dataSha = createHash('sha256').update(dataText).digest('hex');
const rows = dataText.trim().split(/\r?\n/).slice(1).map((line) => {
  const [timestamp, value] = line.split(',');
  return { timestamp, value: Number(value) };
});
if (rows.length !== 10320) throw new Error('unexpected row count');
const nTrain = 7224;
const train = rows.slice(0, nTrain), test = rows.slice(nTrain);
if ([...train, ...test].some((r) => !Number.isInteger(r.value))) throw new Error('non-integer count');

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
function parseTime(s) { return Date.parse(s.replace(' ', 'T').replace(/\.\d+$/, '') + 'Z'); }
function bucketOf(ts) {
  const d = new Date(ts.replace(' ', 'T') + 'Z');
  return d.getUTCDay() * 48 + d.getUTCHours() * 2 + Math.floor(d.getUTCMinutes() / 30);
}
const labelRaw = JSON.parse(readFileSync(join(ROOT, 'data', 'nab_taxi_labels.json'), 'utf8'));
const labelWindows = labelRaw.windows.map(([start, end]) => ({ start, end, startMs: parseTime(start), endMs: parseTime(end) }));
function insideAny(ts, windows) { const ms = parseTime(ts); return windows.find((e) => ms >= e.startMs && ms <= e.endMs) || null; }

// Training normal mask uses only historic windows intersecting training.
const normalTrain = [];
let maskedTrainAnomalies = 0;
for (let t = 0; t < nTrain; t++) {
  if (insideAny(train[t].timestamp, labelWindows)) maskedTrainAnomalies++;
  else normalTrain.push(t);
}
if (normalTrain.length < 6800) throw new Error(`too few normal training rows: ${normalTrain.length}`);
const sums = new Float64Array(336), counts = new Uint32Array(336);
for (const t of normalTrain) { const b = bucketOf(train[t].timestamp); sums[b] += train[t].value; counts[b]++; }
const globalNormalMean = normalTrain.reduce((s, t) => s + train[t].value, 0) / normalTrain.length;
const muBucket = new Float64Array(336);
let missingBuckets = 0;
for (let b = 0; b < 336; b++) {
  if (counts[b] === 0) { muBucket[b] = globalNormalMean; missingBuckets++; }
  else muBucket[b] = sums[b] / counts[b];
}
const trainB = normalTrain.map((t) => bucketOf(train[t].timestamp));
const trainY = normalTrain.map((t) => train[t].value);
const trainMu = trainB.map((b) => muBucket[b]);
function totalLL(r) {
  let s = 0;
  for (let i = 0; i < trainY.length; i++) s += nbLogPmf(trainY[i], trainMu[i], r);
  return s;
}
const gridMin = Math.log(0.05), gridMax = Math.log(2000), gridN = 1200;
let bestIndex = -1, bestLL = -Infinity;
for (let i = 0; i < gridN; i++) {
  const r = Math.exp(gridMin + (gridMax - gridMin) * i / (gridN - 1));
  const ll = totalLL(r);
  if (ll > bestLL) { bestLL = ll; bestIndex = i; }
}
let lo = Math.exp(gridMin + (gridMax - gridMin) * Math.max(0, bestIndex - 1) / (gridN - 1));
let hi = Math.exp(gridMin + (gridMax - gridMin) * Math.min(gridN - 1, bestIndex + 1) / (gridN - 1));
for (let it = 0; it < 60; it++) {
  const m1 = lo + (hi - lo) / 3, m2 = hi - (hi - lo) / 3;
  if (totalLL(m1) < totalLL(m2)) lo = m1; else hi = m2;
}
const rHat = (lo + hi) / 2;
const trainTotalLL = totalLL(rHat);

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
    if ((logp < -80 || logp < -745) && sum > 0) break;
    if (logp < -745 && sum === 0) return 0;
  }
  return Math.min(1, sum);
}
const testStartMs = parseTime(test[0].timestamp), testEndMs = parseTime(test.at(-1).timestamp);
const overlappingEvents = labelWindows.filter((e) => e.endMs >= testStartMs && e.startMs <= testEndMs)
  .map((e, i) => ({ id: i, start: e.start, end: e.end, startMs: e.startMs, endMs: e.endMs,
    availableStartMs: Math.max(e.startMs, testStartMs), availableEndMs: Math.min(e.endMs, testEndMs) }));
const alerts = [];
let tpAlerts = 0, fpAlerts = 0, windowsInLabels = 0, windowsOutside = 0;
const testZ = new Float64Array(test.length);
for (let t = 0; t < test.length; t++) {
  const tsMs = parseTime(test[t].timestamp);
  const event = overlappingEvents.find((e) => tsMs >= e.availableStartMs && tsMs <= e.availableEndMs) || null;
  if (event) windowsInLabels++; else windowsOutside++;
  const b = bucketOf(test[t].timestamp), mu = muBucket[b], r = rHat, y = test[t].value;
  const z = (y - mu) / Math.sqrt(mu + mu * mu / r);
  testZ[t] = z;
  let p = null, side = null;
  if (z < -1.5) { p = lowerTail(y, mu, r); side = 'lower'; }
  else if (z > 1.5) { p = upperTail(y, mu, r); side = 'upper'; }
  if (p !== null && p < 0.00003) {
    alerts.push({ index: t, timestamp: test[t].timestamp, y, mu, z, p, side, insideLabel: event ? event.id : null });
    if (event) tpAlerts++; else fpAlerts++;
  }
}
const eventResults = overlappingEvents.map((e) => {
  const inside = alerts.filter((a) => a.insideLabel === e.id);
  const first = inside[0] || null;
  return { id: e.id, start: e.start, end: e.end, detected: inside.length > 0, alertCount: inside.length,
    firstAlert: first ? first.timestamp : null,
    delayFromWindowStartWindows: first ? Math.round((parseTime(first.timestamp) - e.startMs) / 1800000) : null,
    delayFromAvailableStartWindows: first ? Math.round((parseTime(first.timestamp) - Math.max(e.startMs, testStartMs)) / 1800000) : null,
    delayFromObservableStartWindows: first ? Math.round((parseTime(first.timestamp) - Math.max(e.startMs, testStartMs)) / 1800000) : null };
});
const detectedDelaysFromWindowStart = eventResults.filter((e) => e.detected).map((e) => e.delayFromWindowStartWindows).sort((a, b) => a - b);
const detectedDelays = eventResults.filter((e) => e.detected).map((e) => e.delayFromObservableStartWindows).sort((a, b) => a - b);
function median(xs) { if (!xs.length) return null; const m = Math.floor(xs.length / 2); return xs.length % 2 ? xs[m] : (xs[m - 1] + xs[m]) / 2; }
const outsideRate = fpAlerts / windowsOutside, withinFraction = tpAlerts / windowsInLabels;
const decision = {
  q1AllEventsDetected: overlappingEvents.length > 0 && eventResults.every((e) => e.detected),
  q2OutsideAlertRate: outsideRate <= 0.01,
  q3MedianDelay: median(detectedDelays) !== null && median(detectedDelays) <= 48,
};
const elapsedMs = performance.now() - started;
const evidence = {
  pilot: 'PILOT-051-taxi-operational-stable-alarm', generated_at_utc: new Date().toISOString(),
  prereg: 'PILOT-051-taxi-operational-stable-alarm.md',
  data: { taxiSha256: dataSha, rows: rows.length, trainRows: train.length, testRows: test.length,
    testStart: test[0].timestamp, testEnd: test.at(-1).timestamp },
  labels: { sourceUrl: labelRaw.source, sourceKey: labelRaw.source_key, sourceTextSha256: labelRaw.source_text_sha256,
    localExtractSha256: createHash('sha256').update(readFileSync(join(ROOT, 'data', 'nab_taxi_labels.json'))).digest('hex'),
    allWindows: labelWindows.map((e) => [e.start, e.end]), overlappingEvents,
    trainMaskedAnomalyRows: maskedTrainAnomalies, normalTrainRows: normalTrain.length },
  model: { family: 'stable weekday x half-hour NB2, normal-training-only fit; no AR/online adapt',
    normalTrainRows: normalTrain.length, maskedTrainAnomalies, missingBuckets, globalNormalMean,
    rHat, trainNormalTotalLogLik: trainTotalLL, gridMin, gridMax, gridN, goldenIterations: 60,
    muMin: Math.min(...muBucket), muMax: Math.max(...muBucket) },
  alertRule: { twoSided: true, pThreshold: 0.00003, computeOnlyAbsZOver: 1.5,
    selectionNote: 'alpha chosen from P50 diagnostic scan on the already-seen test; development operating point, not confirmation' },
  results: { alertsCount: alerts.length, tpAlerts, fpAlerts, windowsInLabels, windowsOutside,
    withinWindowAlertFraction: withinFraction, outsideWindowAlertRate: outsideRate,
    precision: alerts.length ? tpAlerts / alerts.length : null, events: eventResults,
    detectedEvents: eventResults.filter((e) => e.detected).length,
    detectionsDelaysFromWindowStartWindows: detectedDelaysFromWindowStart,
    medianDelayFromWindowStartWindows: median(detectedDelaysFromWindowStart),
    detectionsDelaysFromObservableStartWindows: detectedDelays, medianDelayWindows: median(detectedDelays),
    alerts },
  perWindow: { z: Array.from(testZ), mu: Array.from(test.map((r) => muBucket[bucketOf(r.timestamp)])) },
  decision: { ...decision, h51Pass: Object.values(decision).every(Boolean) },
  timing: { clock: 'node:perf_hooks performance.now', elapsedMs, budgetMs: 120000, withinBudget: elapsedMs <= 120000 },
};
const text = JSON.stringify(evidence, null, 2) + '\n';
const sha = createHash('sha256').update(text).digest('hex');
writeFileSync(join(EVIDENCE_DIR, 'p51-taxi-operational-stable-evidence.json'), text, 'utf8');
writeFileSync(join(EVIDENCE_DIR, 'p51-taxi-operational-stable-evidence.sha256'), `${sha}  p51-taxi-operational-stable-evidence.json\n`, 'utf8');
console.log(JSON.stringify({ data: evidence.data, labels: { trainMaskedAnomalyRows: maskedTrainAnomalies, normalTrainRows: normalTrain.length, overlappingEvents: overlappingEvents.length },
  model: evidence.model, results: { ...evidence.results, alerts: undefined }, decision: evidence.decision,
  timing: evidence.timing, evidenceSha256: sha }, null, 2));
