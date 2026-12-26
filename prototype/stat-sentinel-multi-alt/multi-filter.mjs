// PILOT-008: equal-weight mixture over several shifted-H1 HMM predictive filters.
import { maxLikelihoodRatioCusum, firstLikelihoodRatioCusumExceed } from '../stat-sentinel-dual-filter/dual-filter.mjs';

export const BASE = Object.freeze({
  stayProb: 0.95,
  h0: Object.freeze({ lambdaLow: 3, lambdaHigh: 9 }),
  altDeltas: Object.freeze([1.5, 3, 4.5]),
});
export { maxLikelihoodRatioCusum, firstLikelihoodRatioCusumExceed };

function forwardPredictiveLogLik(counts, lambdaLow, lambdaHigh, stayProb, logFact) {
  const logLow = Math.log(lambdaLow), logHigh = Math.log(lambdaHigh);
  const n = counts.length;
  const logp = new Float64Array(n);
  let postH = 0.5;
  for (let t = 0; t < n; t++) {
    const priorH = t === 0 ? 0.5 : stayProb * postH + (1 - stayProb) * (1 - postH);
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

/** ell_t = log(mean_delta p_delta(X_t|past)) - log p_H0(X_t|past). */
export function multiAlternativeLogBF(counts, model = BASE) {
  let maxCount = 0;
  for (let t = 0; t < counts.length; t++) if (counts[t] > maxCount) maxCount = counts[t];
  const logFact = new Float64Array(maxCount + 1);
  for (let i = 2; i <= maxCount; i++) logFact[i] = logFact[i - 1] + Math.log(i);
  const l0 = forwardPredictiveLogLik(counts, model.h0.lambdaLow, model.h0.lambdaHigh, model.stayProb, logFact);
  const lAlt = model.altDeltas.map((delta) => forwardPredictiveLogLik(
    counts, model.h0.lambdaLow + delta, model.h0.lambdaHigh + delta, model.stayProb, logFact,
  ));
  const ell = new Float64Array(counts.length);
  const logM = Math.log(model.altDeltas.length);
  for (let t = 0; t < counts.length; t++) {
    let m = -Infinity;
    for (const l of lAlt) if (l[t] > m) m = l[t];
    let sum = 0;
    for (const l of lAlt) sum += Math.exp(l[t] - m);
    ell[t] = (m + Math.log(sum) - logM) - l0[t];
  }
  return ell;
}
