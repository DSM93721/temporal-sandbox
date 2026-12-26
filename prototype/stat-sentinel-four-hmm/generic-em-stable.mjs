// Numerically stable K-state Poisson HMM Baum-Welch for high-count real data.
// Emission probabilities are scaled per window by their cross-state maximum.
import { stationary, logFactorials } from './generic-em.mjs';

function sortedStates(lambdas, T) {
  const K = lambdas.length;
  const order = Array.from({ length: K }, (_, i) => i).sort((a, b) => lambdas[a] - lambdas[b]);
  return { lambdas: order.map((i) => lambdas[i]), T: order.map((i) => order.map((j) => T[i][j])) };
}

export function forwardPredictiveLogLikStable(counts, lambdas, T) {
  const K = lambdas.length;
  let maxCount = 0;
  for (const x of counts) if (x > maxCount) maxCount = x;
  const lf = logFactorials(maxCount);
  const logLam = lambdas.map(Math.log);
  const n = counts.length;
  const logp = new Float64Array(n);
  let alpha = stationary(T);
  for (let t = 0; t < n; t++) {
    const x = counts[t];
    const prior = new Float64Array(K);
    if (t === 0) for (let i = 0; i < K; i++) prior[i] = alpha[i];
    else {
      for (let i = 0; i < K; i++) {
        const ai = alpha[i];
        if (ai === 0) continue;
        for (let j = 0; j < K; j++) prior[j] += ai * T[i][j];
      }
    }
    const le = new Float64Array(K);
    let m = -Infinity;
    for (let s = 0; s < K; s++) { le[s] = -lambdas[s] + x * logLam[s] - lf[x]; if (le[s] > m) m = le[s]; }
    const w = new Float64Array(K);
    let c = 0;
    for (let s = 0; s < K; s++) { w[s] = Math.exp(le[s] - m); c += prior[s] * w[s]; }
    if (!(c > 0) || !Number.isFinite(c)) throw new Error('non-positive stable predictive c');
    logp[t] = Math.log(c) + m;
    alpha = new Float64Array(K);
    for (let s = 0; s < K; s++) alpha[s] = prior[s] * w[s] / c;
  }
  return logp;
}

export function estimatePoissonHmmStable(sequences, {
  init, maxIter = 160, tol = 1e-7, patience = 2, minLambda = 1e-9, minTransition = 1e-12,
} = {}) {
  if (!Array.isArray(sequences) || sequences.length === 0) throw new Error('no sequences');
  const K = init.lambdas.length;
  let lambdas = [...init.lambdas];
  let T = init.T.map((row) => [...row]);
  let maxCount = 0, totalWindows = 0;
  for (const s of sequences) { totalWindows += s.length; for (const x of s) if (x > maxCount) maxCount = x; }
  const logFact = logFactorials(maxCount);
  let converged = false, iterations = 0, logLikStart = null, logLikEnd = null, stable = 0;
  for (let iter = 0; iter < maxIter; iter++) {
    iterations = iter + 1;
    const logLam = lambdas.map(Math.log);
    const pi = stationary(T);
    let iterLogLik = 0;
    const sumGamma = new Float64Array(K), sumGammaX = new Float64Array(K);
    const sumXi = Array.from({ length: K }, () => new Float64Array(K));
    for (const counts of sequences) {
      const n = counts.length;
      const emit = Array.from({ length: K }, () => new Float64Array(n));
      const logShift = new Float64Array(n);
      for (let t = 0; t < n; t++) {
        const x = counts[t], lf = logFact[x];
        let m = -Infinity;
        const le = new Float64Array(K);
        for (let s = 0; s < K; s++) { le[s] = -lambdas[s] + x * logLam[s] - lf; if (le[s] > m) m = le[s]; }
        logShift[t] = m;
        for (let s = 0; s < K; s++) emit[s][t] = Math.exp(le[s] - m);
      }
      const alpha = Array.from({ length: K }, () => new Float64Array(n));
      const c = new Float64Array(n);
      for (let t = 0; t < n; t++) {
        const raw = new Float64Array(K);
        if (t === 0) {
          for (let j = 0; j < K; j++) raw[j] = pi[j] * emit[j][0];
        } else {
          for (let i = 0; i < K; i++) {
            const ai = alpha[i][t - 1];
            if (ai === 0) continue;
            for (let j = 0; j < K; j++) raw[j] += ai * T[i][j] * emit[j][t];
          }
        }
        let ct = 0;
        for (let j = 0; j < K; j++) ct += raw[j];
        if (!(ct > 0) || !Number.isFinite(ct)) throw new Error('non-positive stable forward scale');
        c[t] = ct;
        for (let j = 0; j < K; j++) alpha[j][t] = raw[j] / ct;
        iterLogLik += Math.log(ct) + logShift[t];
      }
      for (let i = 0; i < K; i++) {
        const gi = alpha[i][n - 1];
        sumGamma[i] += gi; sumGammaX[i] += gi * counts[n - 1];
      }
      let beta = new Float64Array(K).fill(1);
      for (let t = n - 2; t >= 0; t--) {
        const scaledNext = new Float64Array(K);
        for (let j = 0; j < K; j++) scaledNext[j] = emit[j][t + 1] * beta[j] / c[t + 1];
        const betaNext = new Float64Array(K);
        for (let i = 0; i < K; i++) {
          let b = 0; for (let j = 0; j < K; j++) b += T[i][j] * scaledNext[j];
          betaNext[i] = b;
        }
        for (let i = 0; i < K; i++) for (let j = 0; j < K; j++) sumXi[i][j] += alpha[i][t] * T[i][j] * scaledNext[j];
        for (let i = 0; i < K; i++) {
          const gi = alpha[i][t] * betaNext[i];
          sumGamma[i] += gi; sumGammaX[i] += gi * counts[t];
        }
        beta = betaNext;
      }
    }
    const newLambdas = Array(K);
    for (let i = 0; i < K; i++) newLambdas[i] = Math.max(minLambda, sumGammaX[i] / Math.max(sumGamma[i], 1e-300));
    const newT = Array.from({ length: K }, () => new Array(K));
    for (let i = 0; i < K; i++) {
      let rowTotal = 0; for (let j = 0; j < K; j++) rowTotal += sumXi[i][j];
      if (!(rowTotal > 0)) rowTotal = 1;
      let norm = 0;
      for (let j = 0; j < K; j++) { newT[i][j] = Math.max(minTransition, sumXi[i][j] / rowTotal); norm += newT[i][j]; }
      for (let j = 0; j < K; j++) newT[i][j] /= norm;
    }
    const avgLL = iterLogLik / totalWindows;
    if (logLikStart === null) logLikStart = avgLL;
    const rel = logLikEnd === null ? Infinity : Math.abs(avgLL - logLikEnd) / Math.max(1e-300, Math.abs(logLikEnd));
    logLikEnd = avgLL;
    lambdas = newLambdas; T = newT;
    if (rel < tol) { stable++; if (stable >= patience) { converged = true; break; } } else stable = 0;
  }
  const sorted = sortedStates(lambdas, T);
  let finalTotal = 0;
  for (const s of sequences) { const lp = forwardPredictiveLogLikStable(s, sorted.lambdas, sorted.T); for (const x of lp) finalTotal += x; }
  return {
    stateCount: K, lambdas: sorted.lambdas, T: sorted.T,
    converged, iterations, logLikStart, logLikEnd,
    finalAvgLogLik: finalTotal / totalWindows, totalLogLik: finalTotal, totalWindows,
  };
}
