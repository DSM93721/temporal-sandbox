// Predictive one-step Bayes-factor evidence for a fitted K-state Poisson HMM.
import { forwardPredictiveLogLik, logFactorials } from './generic-em.mjs';

export function pairedEvidence(counts, model) {
  const { lambdas, T, mixDeltas, knownDelta } = model;
  if (!Array.isArray(lambdas) || lambdas.length !== T.length) throw new Error('invalid model');
  if (!Array.isArray(mixDeltas) || mixDeltas.length === 0) throw new Error('missing delta grid');
  const knownIndex = mixDeltas.indexOf(knownDelta);
  if (knownIndex < 0) throw new Error('known delta must be in frozen mixture grid');
  let maxCount = 0;
  for (const x of counts) if (x > maxCount) maxCount = x;
  const lf = logFactorials(maxCount);
  const l0 = forwardPredictiveLogLik(counts, lambdas, T, lf);
  const alt = mixDeltas.map((d) => forwardPredictiveLogLik(counts, lambdas.map((l) => l + d), T, lf));
  const mixture = new Float64Array(counts.length);
  const known = new Float64Array(counts.length);
  const logM = Math.log(mixDeltas.length);
  for (let t = 0; t < counts.length; t++) {
    let m = alt[0][t];
    for (let k = 1; k < alt.length; k++) if (alt[k][t] > m) m = alt[k][t];
    let sum = 0;
    for (const a of alt) sum += Math.exp(a[t] - m);
    mixture[t] = m + Math.log(sum) - logM - l0[t];
    known[t] = alt[knownIndex][t] - l0[t];
  }
  return { mixture, known };
}

export function streamLogLik(counts, lambdas, T) {
  const lp = forwardPredictiveLogLik(counts, lambdas, T);
  let total = 0;
  for (let t = 0; t < lp.length; t++) total += lp[t];
  return total;
}
