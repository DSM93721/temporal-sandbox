// HMM innovation whitening + standardized one-sided CUSUM for PILOT-006.
export const HMM = Object.freeze({
  lambdaLow: 3,
  lambdaHigh: 9,
  stayProb: 0.95,
  cusumReference: 0.5,
});

/** One-step predictive innovations under the known normal two-state Markov-modulated Poisson model. */
export function hmmInnovations(counts, model = HMM) {
  const { lambdaLow, lambdaHigh, stayProb } = model;
  let maxCount = 0;
  for (let t = 0; t < counts.length; t++) if (counts[t] > maxCount) maxCount = counts[t];
  const logFact = new Float64Array(maxCount + 1);
  for (let i = 2; i <= maxCount; i++) logFact[i] = logFact[i - 1] + Math.log(i);
  const logLow = Math.log(lambdaLow), logHigh = Math.log(lambdaHigh);
  const delta = lambdaHigh - lambdaLow;
  let postH = 0.5;
  const z = new Float64Array(counts.length);
  for (let t = 0; t < counts.length; t++) {
    const priorH = t === 0 ? 0.5 : stayProb * postH + (1 - stayProb) * (1 - postH);
    const priorL = 1 - priorH;
    const x = counts[t];
    const mean = priorH * lambdaHigh + priorL * lambdaLow;
    const variance = mean + priorH * priorL * delta * delta;
    z[t] = (x - mean) / Math.sqrt(variance);

    const logwH = Math.log(priorH) + x * logHigh - lambdaHigh - logFact[x];
    const logwL = Math.log(priorL) + x * logLow - lambdaLow - logFact[x];
    const m = Math.max(logwH, logwL);
    const wH = Math.exp(logwH - m), wL = Math.exp(logwL - m);
    postH = wH / (wH + wL);
  }
  return z;
}

export function maxStandardizedCusum(zs, reference = HMM.cusumReference) {
  let s = 0, max = 0;
  for (let t = 0; t < zs.length; t++) {
    s = Math.max(0, s + zs[t] - reference);
    if (s > max) max = s;
  }
  return max;
}

export function firstStandardizedCusumExceed(zs, threshold, reference = HMM.cusumReference) {
  let s = 0;
  for (let t = 0; t < zs.length; t++) {
    s = Math.max(0, s + zs[t] - reference);
    if (s > threshold) return t;
  }
  return -1;
}
