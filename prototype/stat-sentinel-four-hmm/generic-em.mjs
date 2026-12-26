// Generic K-state Poisson HMM Baum-Welch for normal-data state-count selection.
// State emissions are Poisson(lambda_s); transitions are stationary homogeneous.

export function stationary(T) {
  const K = T.length;
  let pi = Array(K).fill(1 / K);
  for (let it = 0; it < 1000; it++) {
    const next = Array(K).fill(0);
    for (let i = 0; i < K; i++) for (let j = 0; j < K; j++) next[j] += pi[i] * T[i][j];
    let diff = 0;
    for (let i = 0; i < K; i++) diff = Math.max(diff, Math.abs(next[i] - pi[i]));
    pi = next;
    if (diff < 1e-15) break;
  }
  const sum = pi.reduce((a, b) => a + b, 0);
  return pi.map((x) => x / sum);
}

export function moments(lambdas, T) {
  const pi = stationary(T);
  const mean = pi.reduce((s, w, i) => s + w * lambdas[i], 0);
  const second = pi.reduce((s, w, i) => s + w * lambdas[i] * lambdas[i], 0);
  return { stationary: pi, mean, variance: second - mean * mean + mean };
}

export function logFactorials(maxCount) {
  const logFact = new Float64Array(maxCount + 1);
  for (let i = 2; i <= maxCount; i++) logFact[i] = logFact[i - 1] + Math.log(i);
  return logFact;
}

/** Per-window one-step predictive log likelihood under a K-state Poisson HMM. */
export function forwardPredictiveLogLik(counts, lambdas, T, logFact = null) {
  const K = lambdas.length;
  if (T.length !== K) throw new Error('state count mismatch');
  if (logFact === null) {
    let maxCount = 0;
    for (const x of counts) if (x > maxCount) maxCount = x;
    logFact = logFactorials(maxCount);
  }
  const logLam = lambdas.map(Math.log);
  const emit = Array.from({ length: K }, () => new Float64Array(logFact.length));
  for (let s = 0; s < K; s++) {
    for (let x = 0; x < emit[s].length; x++) {
      emit[s][x] = Math.exp(-lambdas[s] + x * logLam[s] - logFact[x]);
    }
  }
  const n = counts.length;
  const logp = new Float64Array(n);
  let alpha = stationary(T);
  for (let t = 0; t < n; t++) {
    const prior = t === 0 ? alpha : new Float64Array(K);
    if (t > 0) {
      for (let i = 0; i < K; i++) {
        const ai = alpha[i];
        if (ai === 0) continue;
        for (let j = 0; j < K; j++) prior[j] += ai * T[i][j];
      }
    }
    const x = counts[t];
    const raw = new Float64Array(K);
    let c = 0;
    for (let j = 0; j < K; j++) { raw[j] = prior[j] * emit[j][x]; c += raw[j]; }
    if (!(c > 0) || !Number.isFinite(c)) throw new Error('non-positive predictive likelihood');
    logp[t] = Math.log(c);
    alpha = new Float64Array(K);
    for (let j = 0; j < K; j++) alpha[j] = raw[j] / c;
  }
  return logp;
}

export function totalLogLik(sequences, lambdas, T) {
  let total = 0;
  for (const counts of sequences) {
    const lp = forwardPredictiveLogLik(counts, lambdas, T);
    for (let t = 0; t < lp.length; t++) total += lp[t];
  }
  return total;
}

function sortedStates(lambdas, T) {
  const K = lambdas.length;
  const order = Array.from({ length: K }, (_, i) => i).sort((a, b) => lambdas[a] - lambdas[b]);
  return {
    lambdas: order.map((i) => lambdas[i]),
    T: order.map((i) => order.map((j) => T[i][j])),
  };
}

function validateSequences(sequences) {
  if (!Array.isArray(sequences) || sequences.length === 0) throw new Error('need non-empty sequence array');
  for (const s of sequences) {
    if (!s || s.length === 0) throw new Error('empty sequence');
    for (let t = 0; t < s.length; t++) {
      if (!Number.isInteger(s[t]) || s[t] < 0) throw new Error('counts must be non-negative integers');
    }
  }
}

/** Deterministic data-driven initializer: pooled empirical quantiles plus symmetric sticky T. */
export function quantileInit(sequences, K, { stay = 0.85 } = {}) {
  validateSequences(sequences);
  let max = 0, n = 0;
  for (const s of sequences) { n += s.length; for (const x of s) if (x > max) max = x; }
  const hist = new Uint32Array(max + 1);
  for (const s of sequences) for (const x of s) hist[x]++;
  const lambdas = [];
  let cum = 0, nextQ = 0.5 / K;
  for (let x = 0; x <= max && lambdas.length < K; x++) {
    cum += hist[x] / n;
    while (lambdas.length < K && cum >= nextQ) {
      lambdas.push(Math.max(0.25, x + 0.5));
      nextQ += 1 / K;
    }
  }
  while (lambdas.length < K) lambdas.push(Math.max(0.25, max + 0.5));
  for (let i = 1; i < K; i++) if (lambdas[i] <= lambdas[i - 1]) lambdas[i] = lambdas[i - 1] + 1e-3;
  const off = (1 - stay) / Math.max(1, K - 1);
  const T = Array.from({ length: K }, (_, i) => Array.from({ length: K }, (_, j) => i === j ? stay : off));
  return { lambdas, T };
}

export function estimatePoissonHmm(sequences, {
  init, maxIter = 200, tol = 1e-9, patience = 2, minLambda = 1e-9, minTransition = 1e-12,
} = {}) {
  validateSequences(sequences);
  if (!init || !Array.isArray(init.lambdas) || !Array.isArray(init.T)) throw new Error('missing init');
  const K = init.lambdas.length;
  if (K < 2 || init.T.length !== K) throw new Error('invalid state count');
  for (const row of init.T) {
    if (row.length !== K || row.some((x) => !Number.isFinite(x) || x < 0)) throw new Error('invalid transition matrix');
    if (Math.abs(row.reduce((a, b) => a + b, 0) - 1) > 1e-8) throw new Error('transition row must sum to 1');
  }
  let lambdas = init.lambdas.map((x) => {
    if (!Number.isFinite(x) || x <= 0) throw new Error('invalid initial lambda');
    return x;
  });
  let T = init.T.map((row) => [...row]);
  let maxCount = 0, totalWindows = 0;
  for (const s of sequences) {
    totalWindows += s.length;
    for (const x of s) if (x > maxCount) maxCount = x;
  }
  const logFact = logFactorials(maxCount);
  let converged = false, iterations = 0, logLikStart = null, logLikEnd = null, stable = 0;

  for (let iter = 0; iter < maxIter; iter++) {
    iterations = iter + 1;
    const logLam = lambdas.map(Math.log);
    const pi = stationary(T);
    let iterLogLik = 0;
    const sumGamma = new Float64Array(K);
    const sumGammaX = new Float64Array(K);
    const sumXi = Array.from({ length: K }, () => new Float64Array(K));

    for (const counts of sequences) {
      const n = counts.length;
      const emit = Array.from({ length: K }, () => new Float64Array(n));
      for (let t = 0; t < n; t++) {
        const x = counts[t], lf = logFact[x];
        for (let s = 0; s < K; s++) emit[s][t] = Math.exp(-lambdas[s] + x * logLam[s] - lf);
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
        if (!(ct > 0) || !Number.isFinite(ct)) throw new Error('non-positive forward scale');
        c[t] = ct;
        for (let j = 0; j < K; j++) alpha[j][t] = raw[j] / ct;
        iterLogLik += Math.log(ct);
      }

      for (let i = 0; i < K; i++) {
        const gi = alpha[i][n - 1];
        sumGamma[i] += gi;
        sumGammaX[i] += gi * counts[n - 1];
      }
      let beta = new Float64Array(K).fill(1);
      for (let t = n - 2; t >= 0; t--) {
        const scaledNext = new Float64Array(K);
        for (let j = 0; j < K; j++) scaledNext[j] = emit[j][t + 1] * beta[j] / c[t + 1];
        const betaNext = new Float64Array(K);
        for (let i = 0; i < K; i++) {
          let b = 0;
          for (let j = 0; j < K; j++) b += T[i][j] * scaledNext[j];
          betaNext[i] = b;
        }
        for (let i = 0; i < K; i++) {
          for (let j = 0; j < K; j++) sumXi[i][j] += alpha[i][t] * T[i][j] * scaledNext[j];
        }
        for (let i = 0; i < K; i++) {
          const gi = alpha[i][t] * betaNext[i];
          sumGamma[i] += gi;
          sumGammaX[i] += gi * counts[t];
        }
        beta = betaNext;
      }
    }

    const newLambdas = Array(K);
    for (let i = 0; i < K; i++) {
      newLambdas[i] = Math.max(minLambda, sumGammaX[i] / Math.max(sumGamma[i], 1e-300));
    }
    const newT = Array.from({ length: K }, () => new Array(K));
    for (let i = 0; i < K; i++) {
      let rowTotal = 0;
      for (let j = 0; j < K; j++) rowTotal += sumXi[i][j];
      if (!(rowTotal > 0)) rowTotal = 1;
      let norm = 0;
      for (let j = 0; j < K; j++) {
        newT[i][j] = Math.max(minTransition, sumXi[i][j] / rowTotal);
        norm += newT[i][j];
      }
      for (let j = 0; j < K; j++) newT[i][j] /= norm;
    }
    const avgLL = iterLogLik / totalWindows;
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
  const m = moments(sorted.lambdas, sorted.T);
  const finalTotalLogLik = totalLogLik(sequences, sorted.lambdas, sorted.T);
  const finalAvgLogLik = finalTotalLogLik / totalWindows;
  return {
    stateCount: K, lambdas: sorted.lambdas, T: sorted.T, ...m,
    converged, iterations, logLikStart, logLikEnd, activeLogLik: logLikEnd,
    finalAvgLogLik, totalLogLik: finalTotalLogLik, totalWindows,
  };
}
