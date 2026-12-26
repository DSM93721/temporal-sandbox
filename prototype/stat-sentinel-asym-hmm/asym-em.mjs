// General two-state Poisson HMM Baum-Welch with state-specific persistence (2x2 row-stochastic transition).
export const GENERAL_INIT = Object.freeze({
  lambdaLow: 1.5, lambdaHigh: 10.5, stayLow: 0.85, stayHigh: 0.85,
});

export function stationaryFromStays(stayLow, stayHigh) {
  const a = 1 - stayLow, b = 1 - stayHigh;
  const high = a / (a + b);
  return { high, low: 1 - high };
}

export function impliedMoments(fit) {
  const pi = stationaryFromStays(fit.stayLow, fit.stayHigh);
  const mean = pi.low * fit.lambdaLow + pi.high * fit.lambdaHigh;
  const variance = pi.low * fit.lambdaLow + pi.high * fit.lambdaHigh +
    pi.low * pi.high * (fit.lambdaHigh - fit.lambdaLow) ** 2;
  return { stationaryHigh: pi.high, stationaryLow: pi.low, mean, variance };
}

export function estimateGeneralPoissonHmm(sequences, {
  init = GENERAL_INIT, maxIter = 200, tol = 1e-9, patience = 2,
} = {}) {
  let { lambdaLow, lambdaHigh, stayLow, stayHigh } = init;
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
    const logLow = Math.log(lambdaLow), logHigh = Math.log(lambdaHigh);
    const tLL = stayLow, tLH = 1 - stayLow, tHL = 1 - stayHigh, tHH = stayHigh;
    const pi = stationaryFromStays(stayLow, stayHigh);
    let totalLogLik = 0;
    let sumGL = 0, sumGH = 0, sumGLX = 0, sumGHX = 0;
    let sumLL = 0, sumLH = 0, sumHL = 0, sumHH = 0;

    for (const counts of sequences) {
      const T = counts.length;
      const emitL = new Float64Array(T), emitH = new Float64Array(T);
      for (let t = 0; t < T; t++) {
        const x = counts[t], lf = logFact[x];
        emitL[t] = Math.exp(-lambdaLow + x * logLow - lf);
        emitH[t] = Math.exp(-lambdaHigh + x * logHigh - lf);
      }
      const aL = new Float64Array(T), aH = new Float64Array(T), c = new Float64Array(T);
      for (let t = 0; t < T; t++) {
        let rawL, rawH;
        if (t === 0) {
          rawL = pi.low * emitL[0]; rawH = pi.high * emitH[0];
        } else {
          const prevL = aL[t - 1], prevH = aH[t - 1];
          rawL = (prevL * tLL + prevH * tHL) * emitL[t];
          rawH = (prevL * tLH + prevH * tHH) * emitH[t];
        }
        const ct = rawL + rawH;
        if (!(ct > 0) || !Number.isFinite(ct)) throw new Error('non-positive forward scale');
        c[t] = ct; aL[t] = rawL / ct; aH[t] = rawH / ct;
        totalLogLik += Math.log(ct);
      }

      let gammaL = aL[T - 1], gammaH = aH[T - 1];
      sumGL += gammaL; sumGH += gammaH;
      sumGLX += gammaL * counts[T - 1]; sumGHX += gammaH * counts[T - 1];
      let betaL = 1, betaH = 1;
      for (let t = T - 2; t >= 0; t--) {
        const nextL = emitL[t + 1], nextH = emitH[t + 1], ct1 = c[t + 1];
        const xiLL = aL[t] * tLL * nextL * betaL / ct1;
        const xiLH = aL[t] * tLH * nextH * betaH / ct1;
        const xiHL = aH[t] * tHL * nextL * betaL / ct1;
        const xiHH = aH[t] * tHH * nextH * betaH / ct1;
        sumLL += xiLL; sumLH += xiLH; sumHL += xiHL; sumHH += xiHH;
        betaL = aL[t] > 0 ? (xiLL + xiLH) / aL[t] : 0;
        betaH = aH[t] > 0 ? (xiHL + xiHH) / aH[t] : 0;
        gammaL = aL[t] * betaL; gammaH = aH[t] * betaH;
        sumGL += gammaL; sumGH += gammaH;
        sumGLX += gammaL * counts[t]; sumGHX += gammaH * counts[t];
      }
    }

    const nextLow = sumGLX / sumGL;
    const nextHigh = sumGHX / sumGH;
    const nextStayLow = Math.min(1 - 1e-12, Math.max(1e-12, sumLL / (sumLL + sumLH)));
    const nextStayHigh = Math.min(1 - 1e-12, Math.max(1e-12, sumHH / (sumHH + sumHL)));
    const avgLL = totalLogLik / totalWindows;
    if (logLikStart === null) logLikStart = avgLL;
    const relativeIncrement = logLikEnd === null ? Infinity : Math.abs(avgLL - logLikEnd) / Math.max(1e-300, Math.abs(logLikEnd));
    logLikEnd = avgLL;
    lambdaLow = nextLow; lambdaHigh = nextHigh;
    stayLow = nextStayLow; stayHigh = nextStayHigh;
    if (relativeIncrement < tol) {
      stable++;
      if (stable >= patience) { converged = true; break; }
    } else stable = 0;
  }
  if (lambdaLow > lambdaHigh) {
    [lambdaLow, lambdaHigh] = [lambdaHigh, lambdaLow];
    [stayLow, stayHigh] = [stayHigh, stayLow];
  }
  const moments = impliedMoments({ lambdaLow, lambdaHigh, stayLow, stayHigh });
  return {
    lambdaLow, lambdaHigh, stayLow, stayHigh,
    transLowToLow: stayLow, transLowToHigh: 1 - stayLow,
    transHighToLow: 1 - stayHigh, transHighToHigh: stayHigh,
    ...moments,
    converged, iterations, logLikStart, logLikEnd,
  };
}
