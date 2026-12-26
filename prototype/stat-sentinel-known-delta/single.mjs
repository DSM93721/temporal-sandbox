// PILOT-020: fast single-alternative known-delta H1/H0 predictive LLR CUSUM.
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

function emissionTable(lambdas, logFact) {
  const maxCount = logFact.length - 1;
  return lambdas.map((lambda) => {
    const out = new Float64Array(maxCount + 1);
    const logLam = Math.log(lambda);
    for (let x = 0; x <= maxCount; x++) out[x] = Math.exp(-lambda + x * logLam - logFact[x]);
    return out;
  });
}

function filterStep(prev, T, emit, x) {
  const p0 = prev[0] * T[0][0] + prev[1] * T[1][0] + prev[2] * T[2][0];
  const p1 = prev[0] * T[0][1] + prev[1] * T[1][1] + prev[2] * T[2][1];
  const p2 = prev[0] * T[0][2] + prev[1] * T[1][2] + prev[2] * T[2][2];
  const raw0 = p0 * emit[0][x], raw1 = p1 * emit[1][x], raw2 = p2 * emit[2][x];
  const c = raw0 + raw1 + raw2;
  return { alpha: [raw0 / c, raw1 / c, raw2 / c], logp: Math.log(c) };
}

/** Per-window LLR and CUSUM for the known-delta oracle alternative. */
export function singleKnownEvidence(counts, model, delta = 3) {
  const { lambdas, T } = model;
  const logFact = makeLogFact(counts);
  const emit0 = emissionTable(lambdas, logFact);
  const emit1 = emissionTable(lambdas.map((x) => x + delta), logFact);
  const pi = stationary3(T);
  let alpha0 = [...pi], alpha1 = [...pi], s = 0;
  const ell = new Float64Array(counts.length);
  const cusum = new Float64Array(counts.length);
  for (let t = 0; t < counts.length; t++) {
    const f0 = filterStep(alpha0, T, emit0, counts[t]);
    const f1 = filterStep(alpha1, T, emit1, counts[t]);
    alpha0 = f0.alpha;
    alpha1 = f1.alpha;
    ell[t] = f1.logp - f0.logp;
    s = Math.max(0, s + ell[t]);
    cusum[t] = s;
  }
  return { ell, cusum };
}
