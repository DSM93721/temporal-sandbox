#!/usr/bin/env node
// PILOT-049: audit fixed P47 one-step predictions against NAB taxi labels.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const EVIDENCE_DIR = join(HERE, 'evidence');
mkdirSync(EVIDENCE_DIR, { recursive: true });
const started = performance.now();
const dataText = readFileSync(join(ROOT, 'data', 'nyc_taxi_NAB.csv'), 'utf8');
const lines = dataText.trim().split(/\r?\n/).slice(1);
const rows = lines.map((line) => { const [ts, v] = line.split(','); return { timestamp: ts, value: Number(v) }; });
const train = rows.slice(0, 7224), test = rows.slice(7224);
const p47Path = join(EVIDENCE_DIR, 'p47-taxi-seasonal-ar-online-evidence.json');
const p47Text = readFileSync(p47Path, 'utf8');
const p47 = JSON.parse(p47Text);
const p47Sha = createHash('sha256').update(p47Text).digest('hex');
if (p47.perWindow.z.length !== test.length || p47.perWindow.predictedMean.length !== test.length || p47.perWindow.r.length !== test.length) throw new Error('P47 arrays do not align with test');
const COF = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
  -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
function lgamma(x) {
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lgamma(1 - x);
  x -= 1; let a = COF[0]; const t = x + 7.5;
  for (let i = 1; i < COF.length; i++) a += COF[i] / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}
function logPmf(x, mu, r) {
  return lgamma(x + r) - lgamma(r) - lgamma(x + 1) + r * Math.log(r / (r + mu)) + x * Math.log(mu / (r + mu));
}
function lowerTail(x, mu, r) {
  let logp = r * Math.log(r / (r + mu)), sum = 0;
  for (let j = 0; j <= x; j++) {
    sum += Math.exp(logp);
    if (j < x) logp += Math.log(j + r) - Math.log(j + 1) + Math.log(mu / (r + mu));
  }
  return { p: Math.min(1, sum), method: 'sum-from-zero' };
}
function upperTail(x, mu, r) {
  let logp = logPmf(x, mu, r), sum = 0;
  for (let j = x; j < 1e7; j++) {
    const term = Math.exp(logp); sum += term;
    if (term < 1e-16 && sum > 0) break;
    logp += Math.log(j + r) - Math.log(j + 1) + Math.log(mu / (r + mu));
    if (logp < -80 && sum > 0) break;
  }
  return { p: Math.min(1, sum), method: 'sum-from-y-upward' };
}
function parseTime(s) { return Date.parse(s.replace(' ', 'T').replace(/\.\d+$/, '') + 'Z'); }
const labelRaw = JSON.parse(readFileSync(join(ROOT, 'data', 'nab_taxi_labels.json'), 'utf8'));
const labelWindows = labelRaw.windows.map(([start, end]) => ({ start, end, startMs: parseTime(start), endMs: parseTime(end) }));
const testStartMs = parseTime(test[0].timestamp), testEndMs = parseTime(test.at(-1).timestamp);
const overlappingEvents = labelWindows.filter((e) => e.endMs >= testStartMs && e.startMs <= testEndMs)
  .map((e, i) => ({ id: i, start: e.start, end: e.end, startMs: e.startMs, endMs: e.endMs,
    availableStartMs: Math.max(e.startMs, testStartMs), availableEndMs: Math.min(e.endMs, testEndMs) }));
const alerts = [];
let tpAlerts = 0, fpAlerts = 0, windowsInLabels = 0, windowsOutside = 0;
for (let t = 0; t < test.length; t++) {
  const tsMs = parseTime(test[t].timestamp);
  const event = overlappingEvents.find((e) => tsMs >= e.availableStartMs && tsMs <= e.availableEndMs) || null;
  if (event) windowsInLabels++; else windowsOutside++;
  const z = p47.perWindow.z[t], mu = p47.perWindow.predictedMean[t], r = p47.perWindow.r[t];
  let p = null, side = null, method = null;
  if (z < -1.5) { const q = lowerTail(test[t].value, mu, r); p = q.p; side = 'lower'; method = q.method; }
  else if (z > 1.5) { const q = upperTail(test[t].value, mu, r); p = q.p; side = 'upper'; method = q.method; }
  if (p !== null && p < 0.001) {
    alerts.push({ index: t, timestamp: test[t].timestamp, y: test[t].value, mu, r, z, p, side, method,
      insideLabel: event ? event.id : null });
    if (event) tpAlerts++; else fpAlerts++;
  }
}
const eventResults = overlappingEvents.map((e) => {
  const inside = alerts.filter((a) => a.insideLabel === e.id);
  const first = inside[0] || null;
  return { id: e.id, start: e.start, end: e.end, availableStartIndex: Math.round((e.availableStartMs - testStartMs) / 1800000),
    detected: inside.length > 0, alertCount: inside.length,
    firstAlert: first ? first.timestamp : null, firstAlertIndex: first ? first.index : null,
    delayFromWindowStartWindows: first ? Math.round((parseTime(first.timestamp) - e.startMs) / 1800000) : null,
    delayFromAvailableStartWindows: first ? Math.round((parseTime(first.timestamp) - e.availableStartMs) / 1800000) : null };
});
const detectedDelays = eventResults.filter((e) => e.detected).map((e) => e.delayFromWindowStartWindows).sort((a, b) => a - b);
function median(xs) { if (!xs.length) return null; const m = Math.floor(xs.length / 2); return xs.length % 2 ? xs[m] : (xs[m - 1] + xs[m]) / 2; }
const outsideRate = fpAlerts / windowsOutside, withinFraction = tpAlerts / windowsInLabels;
const decision = {
  q1AllEventsDetected: overlappingEvents.length > 0 && eventResults.every((e) => e.detected),
  q2OutsideAlertRate: outsideRate <= 0.01,
  q3MedianDelay: median(detectedDelays) !== null && median(detectedDelays) <= 48,
};
const evidence = {
  pilot: 'PILOT-049-taxi-anomaly-audit', generated_at_utc: new Date().toISOString(),
  prereg: 'PILOT-049-taxi-anomaly-audit.md',
  data: { taxiSha256: createHash('sha256').update(dataText).digest('hex'), rows: rows.length,
    trainRows: train.length, testRows: test.length, testStart: test[0].timestamp, testEnd: test.at(-1).timestamp },
  model: { p47EvidenceSha256: p47Sha, p47MeanLogLik: p47.comparison.p47MeanLogLik, fixed: true,
    alertRule: { twoSided: true, pThreshold: 0.001, computeOnlyAbsZOver: 1.5 } },
  labels: { sourceUrl: labelRaw.source, sourceKey: labelRaw.source_key, sourceTextSha256: labelRaw.source_text_sha256,
    localExtractSha256: createHash('sha256').update(readFileSync(join(ROOT, 'data', 'nab_taxi_labels.json'))).digest('hex'),
    allWindows: labelWindows.map((e) => [e.start, e.end]), overlappingEvents },
  results: { alertsCount: alerts.length, tpAlerts, fpAlerts, windowsInLabels, windowsOutside,
    withinWindowAlertFraction: withinFraction, outsideWindowAlertRate: outsideRate, precision: alerts.length ? tpAlerts / alerts.length : null,
    events: eventResults, detectedEvents: eventResults.filter((e) => e.detected).length,
    detectionsDelaysFromWindowStartWindows: detectedDelays, medianDelayWindows: median(detectedDelays),
    alerts },
  decision: { ...decision, h49Pass: Object.values(decision).every(Boolean) },
  timing: { clock: 'node:perf_hooks performance.now', elapsedMs: performance.now() - started, budgetMs: 120000,
    withinBudget: performance.now() - started <= 120000 },
};
const text = JSON.stringify(evidence, null, 2) + '\n';
const sha = createHash('sha256').update(text).digest('hex');
writeFileSync(join(EVIDENCE_DIR, 'p49-taxi-anomaly-audit-evidence.json'), text, 'utf8');
writeFileSync(join(EVIDENCE_DIR, 'p49-taxi-anomaly-audit-evidence.sha256'), `${sha}  p49-taxi-anomaly-audit-evidence.json\n`, 'utf8');
console.log(JSON.stringify({ labels: evidence.labels, results: { ...evidence.results, alerts: undefined }, decision: evidence.decision,
  timing: evidence.timing, evidenceSha256: sha }, null, 2));
