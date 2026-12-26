// PILOT-007: H1/H0 dual-filter one-step predictive log-likelihood-ratio CUSUM.
export const DUAL = Object.freeze({
  stayProb: 0.95,
  h0: Object.freeze({ lambdaLow: 3, lambdaHigh: 9 }),
  h1: Object.freeze({ lambdaLow: 6, lambdaHigh: 12 }),
});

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
    const sum = Math.exp(logwH - m) + Math.exp(logwL - m);
    const lse = m + Math.log(sum);
    logp[t] = lse;
    postH = Math.exp(logwH - lse);
  }
  return logp;
}

/** Per-window ell_t = log p_H1(X_t | past) - log p_H0(X_t | past). */
export function dualFilterLogBF(counts, model = DUAL) {
  let maxCount = 0;
  for (let t = 0; t < counts.length; t++) if (counts[t] > maxCount) maxCount = counts[t];
  const logFact = new Float64Array(maxCount + 1);
  for (let i = 2; i <= maxCount; i++) logFact[i] = logFact[i - 1] + Math.log(i);
  const l0 = forwardPredictiveLogLik(counts, model.h0.lambdaLow, model.h0.lambdaHigh, model.stayProb, logFact);
  const l1 = forwardPredictiveLogLik(counts, model.h1.lambdaLow, model.h1.lambdaHigh, model.stayProb, logFact);
  const ell = new Float64Array(counts.length);
  for (let t = 0; t < counts.length; t++) ell[t] = l1[t] - l0[t];
  return ell;
}

/** S_t = max(0, S_{t-1} + ell_t), no extra reference. */
export function maxLikelihoodRatioCusum(ell) {
  let s = 0, max = 0;
  for (let t = 0; t < ell.length; t++) {
    s = Math.max(0, s + ell[t]);
    if (s > max) max = s;
  }
  return max;
}

export function firstLikelihoodRatioCusumExceed(ell, threshold) {
  let s = 0;
  for (let t = 0; t < ell.length; t++) {
    s = Math.max(0, s + ell[t]);
    if (s > threshold) return t;
  }
  return -1;
}
