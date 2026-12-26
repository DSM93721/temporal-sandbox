// Deterministic Baum-Welch EM for a symmetric two-state Poisson HMM. Fits only on normal streams.
import { mulberry32, poissonKnuth } from '../stat-sentinel/rng.mjs';

export const FIT_DOMAIN = 0x51a7e1f1;

function mixFit(index) {
  let x = (FIT_DOMAIN ^ Math.imul((index + 1) >>> 0, 0x9e3779b1)) >>> 0;
  x ^= x >>> 16; x = Math.imul(x, 0x7feb352d) >>> 0;
  x ^= x >>> 15; x = Math.imul(x, 0x846ca68b) >>> 0;
  x ^= x >>> 16;
  return x >>> 0;
}

export function buildFitSeeds(nFit) {
  return Array.from({ length: nFit }, (_, i) => mixFit(i));
}

/** Fresh normal streams from the same known true generator used for fit data. */
export function fitStreams(nFit, windows, lambdaLow = 3, lambdaHigh = 9, stayProb = 0.95) {
  const out = [];
  for (const seed of buildFitSeeds(nFit)) {
    const uniform = mulberry32(seed);
    let high = uniform() < 0.5;
    const counts = new Uint16Array(windows);
    for (let t = 0; t < windows; t++) {
      if (t > 0 && uniform() >= stayProb) high = !high;
      counts[t] = poissonKnuth(uniform, high ? lambdaHigh : lambdaLow);
    }
    out.push(counts);
  }
  return out;
}

/**
 * Scaled forward-backward EM. Symmetric transition p; labelled low/high by initialization.
 */
export function estimatePoissonHmm(sequences, {
  init = { lambdaLow: 1.5, lambdaHigh: 10.5, stayProb: 0.85 },
  maxIter = 200, tol = 1e-9, patience = 2,
} = {}) {
  let lambdaLow = init.lambdaLow, lambdaHigh = init.lambdaHigh, stayProb = init.stayProb;
  let maxCount = 0, totalWindows = 0;
  for (const s of sequences) {
    totalWindows += s.length;
    for (let t = 0; t < s.length; t++) if (s[t] > maxCount) maxCount = s[t];
  }
  const logFact = new Float64Array(maxCount + 1);
  for (let i = 2; i <= maxCount; i++) logFact[i] = logFact[i - 1] + Math.log(i);
  let converged = false, iterations = 0, logLikStart = null, logLikEnd = null;
  let stable = 0;

  for (let iter = 0; iter < maxIter; iter++) {
    iterations = iter + 1;
    const logLow = Math.log(lambdaLow), logHigh = Math.log(lambdaHigh);
    const q = 1 - stayProb;
    let totalLogLik = 0;
    let sumGammaL = 0, sumGammaH = 0, sumGammaLX = 0, sumGammaHX = 0;
    let sumLL = 0, sumHH = 0, sumPairs = 0;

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
          rawL = 0.5 * emitL[0]; rawH = 0.5 * emitH[0];
        } else {
          const prevL = aL[t - 1], prevH = aH[t - 1];
          rawL = (prevL * stayProb + prevH * q) * emitL[t];
          rawH = (prevH * stayProb + prevL * q) * emitH[t];
        }
        const ct = rawL + rawH;
        if (!(ct > 0) || !Number.isFinite(ct)) throw new Error('non-positive forward scale');
        c[t] = ct; aL[t] = rawL / ct; aH[t] = rawH / ct;
        totalLogLik += Math.log(ct);
      }

      // t = T-1 with beta=1
      let gammaL = aL[T - 1], gammaH = aH[T - 1];
      sumGammaL += gammaL; sumGammaH += gammaH;
      sumGammaLX += gammaL * counts[T - 1]; sumGammaHX += gammaH * counts[T - 1];
      let betaL = 1, betaH = 1;
      for (let t = T - 2; t >= 0; t--) {
        const nextL = emitL[t + 1], nextH = emitH[t + 1], ct1 = c[t + 1];
        const xiLL = aL[t] * stayProb * nextL * betaL / ct1;
        const xiLH = aL[t] * q * nextH * betaH / ct1;
        const xiHL = aH[t] * q * nextL * betaL / ct1;
        const xiHH = aH[t] * stayProb * nextH * betaH / ct1;
        sumLL += xiLL; sumHH += xiHH;
        sumPairs += xiLL + xiLH + xiHL + xiHH;
        betaL = aL[t] > 0 ? (xiLL + xiLH) / aL[t] : 0;
        betaH = aH[t] > 0 ? (xiHL + xiHH) / aH[t] : 0;
        gammaL = aL[t] * betaL; gammaH = aH[t] * betaH;
        sumGammaL += gammaL; sumGammaH += gammaH;
        sumGammaLX += gammaL * counts[t]; sumGammaHX += gammaH * counts[t];
      }
    }

    const nextLow = sumGammaLX / sumGammaL;
    const nextHigh = sumGammaHX / sumGammaH;
    const nextP = (sumLL + sumHH) / sumPairs;
    const avgLL = totalLogLik / totalWindows;
    if (logLikStart === null) logLikStart = avgLL;
    const relativeIncrement = logLikEnd === null ? Infinity : Math.abs(avgLL - logLikEnd) / Math.max(1e-300, Math.abs(logLikEnd));
    logLikEnd = avgLL;
    lambdaLow = nextLow; lambdaHigh = nextHigh; stayProb = nextP;
    if (relativeIncrement < tol) {
      stable++;
      if (stable >= patience) { converged = true; break; }
    } else stable = 0;
  }
  if (lambdaLow > lambdaHigh) {
    [lambdaLow, lambdaHigh] = [lambdaHigh, lambdaLow];
  }
  return { lambdaLow, lambdaHigh, stayProb, converged, iterations, logLikStart, logLikEnd, logLikPerWindowStart: logLikStart, logLikPerWindowEnd: logLikEnd };
}
