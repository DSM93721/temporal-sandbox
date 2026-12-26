#!/usr/bin/env node
// PILOT-052: external blind evaluation of the stable seasonal NB + strict tail rule
// on nine independent NAB Twitter volume count series.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const EVIDENCE_DIR = join(HERE, 'evidence');
mkdirSync(EVIDENCE_DIR, { recursive: true });
const started = performance.now();
const SERIES_DIR = join(ROOT, 'data', 'nab_twitter');
const ORDER = ['AAPL', 'AMZN', 'CRM', 'CVS', 'FB', 'GOOG', 'IBM', 'KO', 'UPS'];
const labelsRaw = JSON.parse(readFileSync(join(ROOT, 'data', 'nab_twitter_labels.json'), 'utf8'));
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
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
function median(xs) { if (!xs.length) return null; const m = Math.floor(xs.length / 2); return xs.length % 2 ? xs[m] : (xs[m - 1] + xs[m]) / 2; }

const seriesResults = [];
for (const name of ORDER) {
  const csvPath = join(SERIES_DIR, `Twitter_volume_${name}.csv`);
  const csv = readFileSync(csvPath, 'utf8');
  const re = /(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}),(\d+)/g;
  const rows = []; let m;
  while ((m = re.exec(csv))) rows.push({ ts: m[1], ms: parseTime(m[1]), value: Number(m[2]) });
  if (rows.length < 1000) throw new Error(`${name}: too few parsed rows`);
  for (let i = 1; i < rows.length; i++) if (rows[i].ms - rows[i - 1].ms !== 300000) throw new Error(`${name}: non-5min gap`);

  // Aggregate 6 consecutive 5-min counts. The bin timestamp is its midpoint.
  const bins = [];
  for (let g = 0; g * 6 + 5 < rows.length; g++) {
    let value = 0;
    for (let j = 0; j < 6; j++) value += rows[g * 6 + j].value;
    const startMs = rows[g * 6].ms, midMs = startMs + 15 * 60 * 1000;
    const d = new Date(midMs);
    const day = d.getUTCDay(), hh = d.getUTCHours() * 2 + Math.floor(d.getUTCMinutes() / 30);
    bins.push({ start: rows[g * 6].ts, mid: d.toISOString(), midMs, value, day, hh, bucket: day * 48 + hh });
  }
  const cut = Math.floor(bins.length / 2);
  const train = bins.slice(0, cut), test = bins.slice(cut);
  const labels = labelsRaw.series[name].windows.map(([s, e], i) => ({ id: i, start: s, end: e, startMs: parseTime(s), endMs: parseTime(e) }));
  const testStartMs = test[0].midMs, testEndMs = test.at(-1).midMs;
  const overlapEvents = labels.filter((e) => e.endMs >= testStartMs && e.startMs <= testEndMs)
    .map((e) => ({ ...e, observableStartMs: Math.max(e.startMs, testStartMs), observableEndMs: Math.min(e.endMs, testEndMs) }));
  const trainNormal = train.filter((x) => !labels.some((e) => x.midMs >= e.startMs && x.midMs <= e.endMs));
  const trainMasked = train.length - trainNormal.length;

  const bucketSum = new Float64Array(336), bucketCnt = new Uint32Array(336);
  const hhSum = new Float64Array(48), hhCnt = new Uint32Array(48);
  let globalSum = 0;
  for (const x of trainNormal) {
    bucketSum[x.bucket] += x.value; bucketCnt[x.bucket]++;
    hhSum[x.hh] += x.value; hhCnt[x.hh]++; globalSum += x.value;
  }
  const globalMean = trainNormal.length ? globalSum / trainNormal.length : 1;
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
  const eAll = bins.map((x) => Math.log((x.value + 1) / (muBucket[x.bucket] + 1)));
  const lags = [1, 2, 48, 336];
  const normalSet = new Set(trainNormal.map((x) => x.midMs));
  const fitIndices = [];
  for (let i = 336; i < cut; i++) if (lags.every((lag) => normalSet.has(bins[i - lag].midMs)) && normalSet.has(bins[i].midMs)) fitIndices.push(i);
  if (fitIndices.length < 300) throw new Error(`${name}: too few conditional fit windows ${fitIndices.length}`);
  function arMean(betas, b, i) {
    let z = b; for (let k = 0; k < lags.length; k++) z += betas[k] * eAll[i - lags[k]];
    return muBucket[bins[i].bucket] * Math.exp(z);
  }
  function condLL(betas, b, r) {
    let sum = 0; for (const i of fitIndices) sum += nbLogPmf(bins[i].value, arMean(betas, b, i), r);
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
  const trainTotalLL = workFit.ll;
  const W = 168, z90 = 1.645;
  const rollingZ = [];
  const seedIndices = fitIndices.slice(-W);
  for (const i of seedIndices) {
    const mu = arMean(workFit.betas, workFit.b, i);
    rollingZ.push((bins[i].value - mu) / Math.sqrt(mu + mu * mu / rHat));
  }
  let scaleMin = Infinity, scaleMax = -Infinity, scaleSum = 0;
  let rtMin = Infinity, rtMax = -Infinity, rtSum = 0;

  const alerts = [];
  let windowsInLabels = 0, windowsOutside = 0, tpAlerts = 0, fpAlerts = 0;
  for (let ti = 0; ti < test.length; ti++) {
    const x = test[ti], idx = cut + ti;
    const ev = overlapEvents.find((e) => x.midMs >= e.startMs && x.midMs <= e.endMs) || null;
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
    let p = null, side = null;
    if (z < -1.5) { p = lowerTail(x.value, mu, r); side = 'lower'; }
    else if (z > 1.5) { p = upperTail(x.value, mu, r); side = 'upper'; }
    if (p !== null && p < 0.00003) {
      alerts.push({ mid: x.mid, midMs: x.midMs, value: x.value, mu, r, z, p, side, insideLabel: ev ? ev.id : null });
      if (ev) tpAlerts++; else fpAlerts++;
    }
    rollingZ.push(zBase); if (rollingZ.length > W) rollingZ.shift();
  }
  const events = overlapEvents.map((e) => {
    const inside = alerts.filter((a) => a.insideLabel === e.id);
    const first = inside[0] || null;
    return { id: e.id, start: e.start, end: e.end, detected: inside.length > 0, alertCount: inside.length,
      firstAlert: first ? first.mid : null,
      delayFromObservableStartWindows: first ? Math.round((first.midMs - e.observableStartMs) / 1800000) : null,
      delayFromOriginalStartWindows: first ? Math.round((first.midMs - e.startMs) / 1800000) : null };
  });
  seriesResults.push({
    name, csvPath: `data/nab_twitter/Twitter_volume_${name}.csv`, csvSha256: sha256(csv),
    rows5min: rows.length, bins30min: bins.length, trainBins: train.length, testBins: test.length,
    testStartMid: test[0].mid, testEndMid: test.at(-1).mid,
    trainMaskedAnomalyBins: trainMasked, normalTrainBins: trainNormal.length,
    labels: labels.length, overlapEvents: overlapEvents.length, missingBuckets, missingHalfHours,
    rHat, fitB: workFit.b, fitBetas: workFit.betas, lags, C: 1, conditionalFitWindows: fitIndices.length,
    trainConditionalLogLik: trainTotalLL,
    online: { W, z90, scaleClip: [1, 2], rClip: [0.1, 1e6], seedWindows: seedIndices.length,
      scaleMin, scaleMax, scaleMean: scaleSum / test.length, rMin: rtMin, rMax: rtMax, rMean: rtSum / test.length },
    muMin: Math.min(...muBucket), muMax: Math.max(...muBucket),
    windowsInLabels, windowsOutside, alertsCount: alerts.length, tpAlerts, fpAlerts,
    events, alerts,
  });
}

const totalEvents = seriesResults.reduce((s, x) => s + x.overlapEvents, 0);
const detectedEvents = seriesResults.reduce((s, x) => s + x.events.filter((e) => e.detected).length, 0);
const delays = seriesResults.flatMap((x) => x.events.filter((e) => e.detected).map((e) => e.delayFromObservableStartWindows)).sort((a, b) => a - b);
const tp = seriesResults.reduce((s, x) => s + x.tpAlerts, 0), fp = seriesResults.reduce((s, x) => s + x.fpAlerts, 0);
const inside = seriesResults.reduce((s, x) => s + x.windowsInLabels, 0), outside = seriesResults.reduce((s, x) => s + x.windowsOutside, 0);
const elapsedMs = performance.now() - started;
const decision = {
  q1Recall: totalEvents >= 10 && detectedEvents / totalEvents >= 0.75,
  q2OutsideRate: outside > 0 && fp / outside <= 0.01,
  q3MedianDelay: median(delays) !== null && median(delays) <= 48,
  q4Valid: seriesResults.length === 9 && seriesResults.every((x) => Number.isFinite(x.rHat) && x.rHat > 0 && x.conditionalFitWindows >= 300) && totalEvents >= 10,
};
const evidence = {
  pilot: 'PILOT-054-twitter-ar-online-upgrade', generated_at_utc: new Date().toISOString(),
  prereg: 'PILOT-054-twitter-ar-online-upgrade.md',
  labelsSource: { sourceUrl: labelsRaw.source, sourceTextSha256: labelsRaw.source_text_sha256,
    localExtractSha256: sha256(readFileSync(join(ROOT, 'data', 'nab_twitter_labels.json'))) },
  design: { series: ORDER, inputCadenceSeconds: 300, aggregation: 'six consecutive 5-min rows -> one 30-min sum',
    midMsOffset: 900000, splitFractionTrain: 0.5, shrinkLambda: 0.5, muFloor: 0.05,
    alertRule: { twoSided: true, pThreshold: 0.00003, computeOnlyAbsZOver: 1.5 },
    delayDefinition: 'first alert midpoint minus max(label start, test start) in 30-min windows',
    rGrid: [0.5, 1, 2, 4, 8, 16, 32, 64, 128, 256], bGrid: [-0.05, 0, 0.05],
    arLags: [1, 2, 48, 336], arC: 1, coordinatePasses: 4, coordinateTernaryIterations: 15,
    online: { W: 168, z90: 1.645, scaleClip: [1, 2], rClip: [0.1, 1e6], residualForRolling: 'base V0 z' } },
  series: seriesResults.map(({ alerts, ...rest }) => ({ ...rest,
    alerts: alerts.map((a) => ({ mid: a.mid, value: a.value, mu: a.mu, z: a.z, p: a.p, side: a.side, insideLabel: a.insideLabel })) })),
  pooled: { totalEvents, detectedEvents, recall: totalEvents ? detectedEvents / totalEvents : null,
    testWindowsInLabels: inside, testWindowsOutside: outside, tpAlerts: tp, fpAlerts: fp,
    outsideAlertRate: outside ? fp / outside : null, precision: tp + fp ? tp / (tp + fp) : null,
    delaysObservableWindows: delays, medianDelayWindows: median(delays) },
  decision: { ...decision, h54Pass: Object.values(decision).every(Boolean) },
  timing: { clock: 'node:perf_hooks performance.now', elapsedMs, budgetMs: 240000, withinBudget: elapsedMs <= 240000 },
};
const text = JSON.stringify(evidence, null, 2) + '\n';
const sha = sha256(text);
writeFileSync(join(EVIDENCE_DIR, 'p54-twitter-ar-online-evidence.json'), text, 'utf8');
writeFileSync(join(EVIDENCE_DIR, 'p54-twitter-ar-online-evidence.sha256'), `${sha}  p54-twitter-ar-online-evidence.json\n`, 'utf8');
console.log(JSON.stringify({ pooled: evidence.pooled,
  series: seriesResults.map((x) => ({ name: x.name, bins: x.bins30min, normal: x.normalTrainBins, rHat: x.rHat,
    overlapEvents: x.overlapEvents, detected: x.events.filter((e) => e.detected).length,
    alerts: x.alertsCount, tp: x.tpAlerts, fp: x.fpAlerts, outside: x.windowsOutside,
    delays: x.events.filter((e) => e.detected).map((e) => e.delayFromObservableStartWindows) })),
  decision: evidence.decision, timing: evidence.timing, evidenceSha256: sha }, null, 2));
