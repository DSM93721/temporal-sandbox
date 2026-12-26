// PILOT-016: 3-state predictive filters and equal-weight unknown-delta mixture evidence.
import { maxLikelihoodRatioCusum, firstLikelihoodRatioCusumExceed } from '../stat-sentinel-dual-filter/dual-filter.mjs';
import { stationary3 } from './em3.mjs';

export { maxLikelihoodRatioCusum, firstLikelihoodRatioCusumExceed };
export const ALT_DELTAS = Object.freeze([1.5, 3, 4.5]);

function forwardPredictiveLogLik(counts, lambdas, T, logFact) {
  const logLam = lambdas.map(Math.log);
  const pi = stationary3(T);
  const n = counts.length;
  const logp = new Float64Array(n);
  let post = [...pi];
  for (let t = 0; t < n; t++) {
    const prior = [0, 0, 0];
    if (t === 0) prior[0] = pi[0], prior[1] = pi[1], prior[2] = pi[2];
    else {
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) prior[j] += post[i] * T[i][j];
    }
    const x = counts[t], lf = logFact[x];
    const logw = [0, 0, 0];
    for (let j = 0; j < 3; j++) logw[j] = Math.log(prior[j]) + x * logLam[j] - lambdas[j] - lf;
    const m = Math.max(logw[0], logw[1], logw[2]);
    const sumExp = Math.exp(logw[0] - m) + Math.exp(logw[1] - m) + Math.exp(logw[2] - m);
    const lse = m + Math.log(sumExp);
    logp[t] = lse;
    for (let j = 0; j < 3; j++) post[j] = Math.exp(logw[j] - lse);
  }
  return logp;
}

/** ell_t = log(mean_delta p_delta(X_t|past)) - log p_H0(X_t|past). */
export function threeMixtureLogBF(counts, model) {
  let maxCount = 0;
  for (let t = 0; t < counts.length; t++) if (counts[t] > maxCount) maxCount = counts[t];
  const logFact = new Float64Array(maxCount + 1);
  for (let i = 2; i <= maxCount; i++) logFact[i] = logFact[i - 1] + Math.log(i);
  const { lambdas, T, altDeltas = ALT_DELTAS } = model;
  const l0 = forwardPredictiveLogLik(counts, lambdas, T, logFact);
  const lAlt = altDeltas.map((delta) =>
    forwardPredictiveLogLik(counts, lambdas.map((l) => l + delta), T, logFact));
  const ell = new Float64Array(counts.length);
  const logM = Math.log(altDeltas.length);
  for (let t = 0; t < counts.length; t++) {
    let m = -Infinity;
    for (const l of lAlt) if (l[t] > m) m = l[t];
    let sum = 0;
    for (const l of lAlt) sum += Math.exp(l[t] - m);
    ell[t] = (m + Math.log(sum) - logM) - l0[t];
  }
  return ell;
}
