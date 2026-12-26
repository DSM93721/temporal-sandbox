#!/usr/bin/env node
// PILOT-028: cheap held-out predictive-likelihood separability probe for 3-state fit vs true 4-state HMM.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { mixSeed } from '../stat-sentinel/rng.mjs';
import { generateScaledFourCounts } from './four-rng.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const EVIDENCE_DIR = join(HERE, 'evidence');
mkdirSync(EVIDENCE_DIR, { recursive: true });
const started = performance.now();
const P25_PATH = join(EVIDENCE_DIR, 'four-confirm-evidence.json');
const p25Text = readFileSync(P25_PATH, 'utf8');
const p25ShaSidecar = readFileSync(join(EVIDENCE_DIR, 'four-confirm-evidence.sha256'), 'utf8').trim().split(/\s+/)[0];
const p25Sha = createHash('sha256').update(p25Text).digest('hex');
assert.equal(p25Sha, p25ShaSidecar);
assert.equal(p25Sha, '1b8f89b64770fb3bfec3878a025bc419857fd0a292847c47f20abb705ea9b2dd');
const p25 = JSON.parse(p25Text);
assert.equal(p25.config.nTest, 4000);
assert.equal(p25.config.domains.test, 0x7e54d7c3);

function stationary(T) {
  const K = T.length;
  let pi = Array(K).fill(1 / K);
  for (let it = 0; it < 1000; it++) {
    const next = Array(K).fill(0);
    for (let i = 0; i < K; i++) for (let j = 0; j < K; j++) next[j] += pi[i] * T[i][j];
    if (Math.max(...next.map((x, i) => Math.abs(x - pi[i]))) < 1e-15) {
      const sum = next.reduce((a, b) => a + b, 0);
      return next.map((x) => x / sum);
    }
    pi = next;
  }
  const sum = pi.reduce((a, b) => a + b, 0);
  return pi.map((x) => x / sum);
}

export function forwardLogLik(counts, lambdas, T) {
  const K = lambdas.length;
  let maxCount = 0;
  for (const x of counts) if (x > maxCount) maxCount = x;
  const lf = new Float64Array(maxCount + 1);
  for (let x = 2; x <= maxCount; x++) lf[x] = lf[x - 1] + Math.log(x);
  const logLam = lambdas.map(Math.log);
  const emit = lambdas.map((lam, s) => {
    const row = new Float64Array(maxCount + 1);
    for (let x = 0; x <= maxCount; x++) row[x] = Math.exp(-lam + x * logLam[s] - lf[x]);
    return row;
  });
  let alpha = stationary(T);
  let total = 0;
  for (const x of counts) {
    const raw = new Float64Array(K);
    for (let i = 0; i < K; i++) for (let j = 0; j < K; j++) raw[j] += alpha[i] * T[i][j];
    let c = 0;
    for (let j = 0; j < K; j++) { raw[j] *= emit[j][x]; c += raw[j]; }
    total += Math.log(c);
    for (let j = 0; j < K; j++) alpha[j] = raw[j] / c;
  }
  return total;
}

function median(a) {
  const b = [...a].sort((x, y) => x - y), m = Math.floor(b.length / 2);
  return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2;
}

const T4 = Array.from({ length: 4 }, (_, i) => Array.from({ length: 4 }, (_, j) => i === j ? 0.95 : 0.05 / 3));
const oracle4 = { lambdas: [8, 16, 28, 44], T: T4 };
const fit3 = p25.fittedModel;
assert.equal(fit3.lambdas.length, 3);

const deltas = [], ll3s = [], ll4s = [];
let sum3 = 0, sum4 = 0, nWindows = 0, positives = 0, beyondBic = 0;
const bicPenalty = (7 / 2) * Math.log(4320);
for (let i = 0; i < 4000; i++) {
  const seed = mixSeed(0x7e54d7c3, i);
  const counts = generateScaledFourCounts(seed, { windows: 4320, k: 4 });
  const ll3 = forwardLogLik(counts, fit3.lambdas, fit3.T);
  const ll4 = forwardLogLik(counts, oracle4.lambdas, oracle4.T);
  const delta = ll4 - ll3;
  deltas.push(delta); ll3s.push(ll3); ll4s.push(ll4);
  sum3 += ll3; sum4 += ll4; nWindows += counts.length;
  if (delta > 0) positives++;
  if (delta > bicPenalty) beyondBic++;
}
const meanDelta = (sum4 - sum3) / nWindows;
const meanLL3 = sum3 / nWindows, meanLL4 = sum4 / nWindows;
const elapsedMs = performance.now() - started;
const strongSignal = meanDelta >= 0.02 && positives / 4000 >= 0.90;
const evidence = {
  pilot: 'PILOT-028-model-selection-signal-probe',
  generated_at_utc: new Date().toISOString(),
  config: {
    nTestStreams: 4000, windowsPerStream: 4320, testDomain: '0x7e54d7c3', k: 4,
    true4Lambdas: oracle4.lambdas, true4T: T4,
  },
  p25Reference: {
    evidenceSha256: p25Sha,
    fitted3: fit3,
  },
  fit3Parameters: 9, oracle4Parameters: 16, deltaParameters: 7,
  bicPenaltyPerStreamNats: bicPenalty,
  results: {
    nStreams: 4000, totalWindows: nWindows,
    meanWindowLogLikFit3: meanLL3, meanWindowLogLikOracle4: meanLL4,
    meanDeltaPerWindowNats: meanDelta,
    deltaTotalNats: sum4 - sum3,
    positiveDeltaStreams: positives, positiveDeltaFraction: positives / 4000,
    beyondBicPenaltyStreams: beyondBic, beyondBicPenaltyFraction: beyondBic / 4000,
    medianDeltaPerStreamNats: median(deltas),
    minDeltaPerStreamNats: Math.min(...deltas), maxDeltaPerStreamNats: Math.max(...deltas),
  },
  decision: { thresholdMeanDeltaPerWindow: 0.02, thresholdPositiveFraction: 0.90, strongSelectionSignal: strongSignal },
  timing: { scope: 're-generate 4000 normal k4 streams + two forward-likelihood evaluations per stream', elapsedMs },
  notes: ['oracle4 uses true generator parameters, not a fitted 4-state EM; this is an optimistic upper bound on held-out likelihood, not a deployable model-selection result'],
};
const text = JSON.stringify(evidence, null, 2) + '\n';
const sha = createHash('sha256').update(text).digest('hex');
writeFileSync(join(EVIDENCE_DIR, 'model-selection-probe-evidence.json'), text, 'utf8');
writeFileSync(join(EVIDENCE_DIR, 'model-selection-probe-evidence.sha256'), sha + '  model-selection-probe-evidence.json\n', 'utf8');
console.log(JSON.stringify({ ...evidence.results, bicPenaltyPerStreamNats: bicPenalty, decision: evidence.decision, elapsedMs, evidenceSha256: sha }, null, 2));
