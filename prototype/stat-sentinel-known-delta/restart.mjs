// PILOT-018: known-delta CUSUM with optional H1 posterior restart from current H0 posterior.
function makeLogFact(counts) {
  let maxCount = 0;
  for (let t = 0; t < counts.length; t++) if (counts[t] > maxCount) maxCount = counts[t];
  const logFact = new Float64Array(maxCount + 1);
  for (let i = 2; i <= maxCount; i++) logFact[i] = logFact[i - 1] + Math.log(i);
  return logFact;
}

function stationary3(T) {
  let pi = [1 / 3, 1 / 3, 1 / 3];
  for (let it = 0; it < 1000; it++) {
    const next = [0, 0, 0];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) next[j] += pi[i] * T[i][j];
    if (Math.max(Math.abs(next[0] - pi[0]), Math.abs(next[1] - pi[1]), Math.abs(next[2] - pi[2])) < 1e-15) {
      const sum = next[0] + next[1] + next[2];
      return next.map((x) => x / sum);
    }
    pi = next;
  }
  const sum = pi[0] + pi[1] + pi[2];
  return pi.map((x) => x / sum);
}

function makeEmission(lambdas, logFact, T) {
  const maxCount = logFact.length - 1;
  const states = lambdas.length;
  const emit = Array.from({ length: states }, (_, s) => {
    const out = new Float64Array(maxCount + 1);
    const logLam = Math.log(lambdas[s]);
    for (let x = 0; x <= maxCount; x++) out[x] = Math.exp(-lambdas[s] + x * logLam - logFact[x]);
    return out;
  });
  return { emit, states };
}

/** Deterministic 3-state filter step; returns normalized posterior and predictive likelihood. */
function step(alpha, T, emit, x) {
  const prior0 = alpha[0] * T[0][0] + alpha[1] * T[1][0] + alpha[2] * T[2][0];
  const prior1 = alpha[0] * T[0][1] + alpha[1] * T[1][1] + alpha[2] * T[2][1];
  const prior2 = alpha[0] * T[0][2] + alpha[1] * T[1][2] + alpha[2] * T[2][2];
  const raw0 = prior0 * emit[0][x];
  const raw1 = prior1 * emit[1][x];
  const raw2 = prior2 * emit[2][x];
  const c = raw0 + raw1 + raw2;
  return { alpha: [raw0 / c, raw1 / c, raw2 / c], logp: Math.log(c) };
}

/**
 * Run the continuous and reset variants in lockstep on one stream.
 * restart=false disables the reset and is used only as an invariance test.
 */
export function knownDeltaCusums(counts, model, { restart = true, trackPosteriors = false } = {}) {
  const { lambdas, T, delta = 3 } = model;
  const logFact = makeLogFact(counts);
  const h0 = makeEmission(lambdas, logFact, T);
  const h1 = makeEmission(lambdas.map((x) => x + delta), logFact, T);
  const pi = stationary3(T);
  let alpha0 = [...pi];
  let alphaC = [...pi];
  let alphaR = [...pi];
  let sContinuous = 0;
  let sReset = 0;
  const n = counts.length;
  const ellContinuous = new Float64Array(n);
  const ellReset = new Float64Array(n);
  const cusumContinuous = new Float64Array(n);
  const cusumReset = new Float64Array(n);
  const postH0 = trackPosteriors ? new Float64Array(3 * n) : null;
  const postReset = trackPosteriors ? new Float64Array(3 * n) : null;
  for (let t = 0; t < n; t++) {
    const x = counts[t];
    const f0 = step(alpha0, T, h0.emit, x);
    const fC = step(alphaC, T, h1.emit, x);
    const fR = step(alphaR, T, h1.emit, x);
    ellContinuous[t] = fC.logp - f0.logp;
    ellReset[t] = fR.logp - f0.logp;
    sContinuous = Math.max(0, sContinuous + ellContinuous[t]);
    sReset = Math.max(0, sReset + ellReset[t]);
    cusumContinuous[t] = sContinuous;
    cusumReset[t] = sReset;
    alpha0 = f0.alpha;
    alphaC = fC.alpha;
    alphaR = restart && sReset === 0 ? f0.alpha : fR.alpha;
    if (trackPosteriors) {
      for (let j = 0; j < 3; j++) {
        postH0[3 * t + j] = alpha0[j];
        postReset[3 * t + j] = alphaR[j];
      }
    }
  }
  return {
    ellContinuous, ellReset, cusumContinuous, cusumReset,
    postH0, postReset,
  };
}

export function maxArray(arr) {
  let m = -Infinity;
  for (let i = 0; i < arr.length; i++) if (arr[i] > m) m = arr[i];
  return m;
}

export function firstAbove(arr, threshold) {
  for (let i = 0; i < arr.length; i++) if (arr[i] > threshold) return i;
  return -1;
}
