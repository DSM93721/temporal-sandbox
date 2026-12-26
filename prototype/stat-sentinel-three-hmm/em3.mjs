// General 3-state Poisson HMM Baum-Welch fitting for PILOT-016.
export const INIT3 = Object.freeze({
  lambdas: Object.freeze([1.5, 5.5, 12.5]),
  stay: 0.85,
  off: 0.075,
});

export function stationary3(T) {
  let pi = [1 / 3, 1 / 3, 1 / 3];
  for (let it = 0; it < 1000; it++) {
    const next = [0, 0, 0];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) next[j] += pi[i] * T[i][j];
    const diff = Math.max(Math.abs(next[0] - pi[0]), Math.abs(next[1] - pi[1]), Math.abs(next[2] - pi[2]));
    pi = next;
    if (diff < 1e-15) break;
  }
  const sum = pi[0] + pi[1] + pi[2];
  return pi.map((x) => x / sum);
}

export function moments3(lambdas, T) {
  const pi = stationary3(T);
  const mean = pi.reduce((s, w, i) => s + w * lambdas[i], 0);
  const second = pi.reduce((s, w, i) => s + w * lambdas[i] * lambdas[i], 0);
  return { stationary: pi, mean, variance: second - mean * mean + mean };
}

function sortedStates(lambdas, T) {
  const order = [0, 1, 2].sort((a, b) => lambdas[a] - lambdas[b]);
  return {
    lambdas: order.map((i) => lambdas[i]),
    T: order.map((i) => order.map((j) => T[i][j])),
  };
}

export function estimateThreeStatePoissonHmm(sequences, {
  init = INIT3, maxIter = 200, tol = 1e-9, patience = 2,
} = {}) {
  let lambdas = [...init.lambdas];
  let T = [
    [init.stay, init.off, init.off],
    [init.off, init.stay, init.off],
    [init.off, init.off, init.stay],
  ];
  let maxCount = 0, totalWindows = 0;
  for (const s of sequences) {
    totalWindows += s.length;
    for (let t = 0; t < s.length; t++) if (s[t] > maxCount) maxCount = s[t];
  }
  const logFact = new Float64Array(maxCount + 1);
  for (let i = 2; i <= maxCount; i++) logFact[i] = logFact[i - 1] + Math.log(i);
  let converged = false, iterations = 0, logLikStart = null, logLikEnd = null, stable = 0;

  for (let iter = 0; iter < maxIter; iter++) {
    iterations = iter + 1;
    const logLam = lambdas.map(Math.log);
    const pi = stationary3(T);
    let totalLogLik = 0;
    const sumGamma = [0, 0, 0], sumGammaX = [0, 0, 0];
    const sumXi = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];

    for (const counts of sequences) {
      const n = counts.length;
      const emit = [new Float64Array(n), new Float64Array(n), new Float64Array(n)];
      for (let t = 0; t < n; t++) {
        const x = counts[t], lf = logFact[x];
        for (let s = 0; s < 3; s++) emit[s][t] = Math.exp(-lambdas[s] + x * logLam[s] - lf);
      }
      const alpha = [new Float64Array(n), new Float64Array(n), new Float64Array(n)];
      const c = new Float64Array(n);
      for (let t = 0; t < n; t++) {
        const raw = [0, 0, 0];
        if (t === 0) {
          for (let j = 0; j < 3; j++) raw[j] = pi[j] * emit[j][0];
        } else {
          for (let i = 0; i < 3; i++) {
            const ai = alpha[i][t - 1];
            if (ai === 0) continue;
            for (let j = 0; j < 3; j++) raw[j] += ai * T[i][j] * emit[j][t];
          }
        }
        const ct = raw[0] + raw[1] + raw[2];
        if (!(ct > 0) || !Number.isFinite(ct)) throw new Error('non-positive forward scale');
        c[t] = ct;
        for (let j = 0; j < 3; j++) alpha[j][t] = raw[j] / ct;
        totalLogLik += Math.log(ct);
      }

      for (let i = 0; i < 3; i++) {
        const gi = alpha[i][n - 1];
        sumGamma[i] += gi;
        sumGammaX[i] += gi * counts[n - 1];
      }
      let beta = [1, 1, 1];
      for (let t = n - 2; t >= 0; t--) {
        const scaledNext = [emit[0][t + 1] * beta[0] / c[t + 1], emit[1][t + 1] * beta[1] / c[t + 1], emit[2][t + 1] * beta[2] / c[t + 1]];
        const betaNext = [0, 0, 0];
        for (let i = 0; i < 3; i++) {
          let b = 0;
          for (let j = 0; j < 3; j++) b += T[i][j] * scaledNext[j];
          betaNext[i] = b;
        }
        for (let i = 0; i < 3; i++) {
          for (let j = 0; j < 3; j++) sumXi[i][j] += alpha[i][t] * T[i][j] * scaledNext[j];
        }
        for (let i = 0; i < 3; i++) {
          const gi = alpha[i][t] * betaNext[i];
          sumGamma[i] += gi;
          sumGammaX[i] += gi * counts[t];
        }
        beta = betaNext;
      }
    }

    const newLambdas = [0, 0, 0];
    for (let i = 0; i < 3; i++) newLambdas[i] = sumGammaX[i] / sumGamma[i];
    const newT = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (let i = 0; i < 3; i++) {
      const rowTotal = sumXi[i][0] + sumXi[i][1] + sumXi[i][2];
      for (let j = 0; j < 3; j++) newT[i][j] = Math.max(1e-12, sumXi[i][j] / rowTotal);
      const norm = newT[i][0] + newT[i][1] + newT[i][2];
      for (let j = 0; j < 3; j++) newT[i][j] /= norm;
    }
    const avgLL = totalLogLik / totalWindows;
    if (logLikStart === null) logLikStart = avgLL;
    const rel = logLikEnd === null ? Infinity : Math.abs(avgLL - logLikEnd) / Math.max(1e-300, Math.abs(logLikEnd));
    logLikEnd = avgLL;
    lambdas = newLambdas; T = newT;
    if (rel < tol) {
      stable++;
      if (stable >= patience) { converged = true; break; }
    } else stable = 0;
  }
  const sorted = sortedStates(lambdas, T);
  const m = moments3(sorted.lambdas, sorted.T);
  return {
    lambdas: sorted.lambdas, T: sorted.T,
    ...m,
    converged, iterations, logLikStart, logLikEnd,
  };
}
