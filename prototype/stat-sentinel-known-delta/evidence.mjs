// PILOT-017: paired known-delta and unknown-delta mixture evidence with one shared H0 forward pass.
export const MIX_DELTAS = Object.freeze([1.5, 3, 4.5]);
export const KNOWN_DELTA = 3;

function makeLogFact(counts) {
  let maxCount = 0;
  for (let t = 0; t < counts.length; t++) if (counts[t] > maxCount) maxCount = counts[t];
  const logFact = new Float64Array(maxCount + 1);
  for (let i = 2; i <= maxCount; i++) logFact[i] = logFact[i - 1] + Math.log(i);
  return logFact;
}

function stationary3(T) {
  let pi = [1 / 3, 1 / 3, 1 / 3];
  for (let it = 0; it < 1000; it++) {
    const next = [0, 0, 0];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) next[j] += pi[i] * T[i][j];
    if (Math.max(Math.abs(next[0] - pi[0]), Math.abs(next[1] - pi[1]), Math.abs(next[2] - pi[2])) < 1e-15) {
      const sum = next[0] + next[1] + next[2];
      return next.map((x) => x / sum);
    }
    pi = next;
  }
  const sum = pi[0] + pi[1] + pi[2];
  return pi.map((x) => x / sum);
}

export function forwardPredictiveLogLik(counts, lambdas, T, logFact = makeLogFact(counts)) {
  if (lambdas.length !== 3 || T.length !== 3) throw new Error('expected three states');
  const maxCount = logFact.length - 1;
  const emit = lambdas.map((lambda) => {
    const out = new Float64Array(maxCount + 1);
    const logLam = Math.log(lambda);
    for (let x = 0; x <= maxCount; x++) out[x] = Math.exp(-lambda + x * logLam - logFact[x]);
    return out;
  });
  const pi = stationary3(T);
  const n = counts.length;
  const logp = new Float64Array(n);
  let alpha = [...pi];
  for (let t = 0; t < n; t++) {
    const x = counts[t];
    const prior = t === 0 ? alpha : [0, 0, 0];
    if (t > 0) {
      for (let i = 0; i < 3; i++) {
        const ai = alpha[i];
        prior[0] += ai * T[i][0]; prior[1] += ai * T[i][1]; prior[2] += ai * T[i][2];
      }
    }
    const raw0 = prior[0] * emit[0][x];
    const raw1 = prior[1] * emit[1][x];
    const raw2 = prior[2] * emit[2][x];
    const c = raw0 + raw1 + raw2;
    logp[t] = Math.log(c);
    alpha = [raw0 / c, raw1 / c, raw2 / c];
  }
  return logp;
}

/** Return per-window mixture and known-delta log predictive Bayes factors. */
export function pairedEvidence(counts, model) {
  const { lambdas, T, mixDeltas = MIX_DELTAS, knownDelta = KNOWN_DELTA } = model;
  const logFact = makeLogFact(counts);
  const l0 = forwardPredictiveLogLik(counts, lambdas, T, logFact);
  const alt = mixDeltas.map((d) => forwardPredictiveLogLik(counts, lambdas.map((l) => l + d), T, logFact));
  const knownIndex = mixDeltas.indexOf(knownDelta);
  if (knownIndex < 0) throw new Error('known delta must be in frozen mixture grid');
  const mixture = new Float64Array(counts.length);
  const known = new Float64Array(counts.length);
  const logM = Math.log(mixDeltas.length);
  for (let t = 0; t < counts.length; t++) {
    let m = alt[0][t];
    for (let k = 1; k < alt.length; k++) if (alt[k][t] > m) m = alt[k][t];
    let sum = 0;
    for (const l of alt) sum += Math.exp(l[t] - m);
    mixture[t] = m + Math.log(sum) - logM - l0[t];
    known[t] = alt[knownIndex][t] - l0[t];
  }
  return { mixture, known };
}
