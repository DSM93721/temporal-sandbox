// General asymmetric-transition H0/H1 predictive filters and equal-weight unknown-delta mixture.
import { maxLikelihoodRatioCusum, firstLikelihoodRatioCusumExceed } from '../stat-sentinel-dual-filter/dual-filter.mjs';

export { maxLikelihoodRatioCusum, firstLikelihoodRatioCusumExceed };
export const ALT_DELTAS = Object.freeze([1.5, 3, 4.5]);

function forwardPredictiveLogLik(counts, lambdaLow, lambdaHigh, stayLow, stayHigh, logFact) {
  const logLow = Math.log(lambdaLow), logHigh = Math.log(lambdaHigh);
  const tLL = stayLow, tLH = 1 - stayLow, tHL = 1 - stayHigh, tHH = stayHigh;
  const a = 1 - stayLow, b = 1 - stayHigh;
  const piHigh = a / (a + b), piLow = 1 - piHigh;
  const n = counts.length;
  const logp = new Float64Array(n);
  let postH = piHigh;
  for (let t = 0; t < n; t++) {
    const priorH = t === 0 ? piHigh : postH * tHH + (1 - postH) * tLH;
    const priorL = 1 - priorH;
    const x = counts[t];
    const logwH = Math.log(priorH) + x * logHigh - lambdaHigh - logFact[x];
    const logwL = Math.log(priorL) + x * logLow - lambdaLow - logFact[x];
    const m = Math.max(logwH, logwL);
    const lse = m + Math.log(Math.exp(logwH - m) + Math.exp(logwL - m));
    logp[t] = lse;
    postH = Math.exp(logwH - lse);
  }
  return logp;
}

/** ell_t = log(mean_delta p_delta(X_t|past)) - log p_H0(X_t|past), with fitted asymmetric transitions. */
export function asymmetricMixtureLogBF(counts, model) {
  let maxCount = 0;
  for (let t = 0; t < counts.length; t++) if (counts[t] > maxCount) maxCount = counts[t];
  const logFact = new Float64Array(maxCount + 1);
  for (let i = 2; i <= maxCount; i++) logFact[i] = logFact[i - 1] + Math.log(i);
  const { lambdaLow, lambdaHigh, stayLow, stayHigh, altDeltas = ALT_DELTAS } = model;
  const l0 = forwardPredictiveLogLik(counts, lambdaLow, lambdaHigh, stayLow, stayHigh, logFact);
  const lAlt = altDeltas.map((delta) =>
    forwardPredictiveLogLik(counts, lambdaLow + delta, lambdaHigh + delta, stayLow, stayHigh, logFact));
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
