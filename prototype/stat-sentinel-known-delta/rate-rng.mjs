// PILOT-020: three-state Poisson counts with an effective-rate multiplier.
// For lambda >= 10 use the PTRS transformed-rejection Poisson sampler (Hoermann); below 10 use Knuth.
import { mulberry32, poissonKnuth } from '../stat-sentinel/rng.mjs';

const LOG_FACT_LIMIT = 5000;
const LOG_FACT = new Float64Array(LOG_FACT_LIMIT + 1);
for (let i = 2; i <= LOG_FACT_LIMIT; i++) LOG_FACT[i] = LOG_FACT[i - 1] + Math.log(i);

export function poissonFast(uniform, lambda) {
  if (!(lambda > 0) || !Number.isFinite(lambda)) throw new Error('invalid Poisson rate');
  if (lambda < 10) return poissonKnuth(uniform, lambda);
  const slam = Math.sqrt(lambda);
  const loglam = Math.log(lambda);
  const b = 0.931 + 2.53 * slam;
  const a = -0.059 + 0.02483 * b;
  const invalpha = 1.1239 + 1.1328 / (b - 3.4);
  const vr = 0.9277 - 3.6224 / (b - 2);
  for (;;) {
    const U = uniform() - 0.5;
    const V = uniform();
    const us = 0.5 - Math.abs(U);
    const k = Math.floor((2 * a / us + b) * U + lambda + 0.43);
    if (k < 0 || k >= LOG_FACT_LIMIT) continue;
    if (us >= 0.07 && V <= vr) return k;
    if (k < 0 || (us < 0.013 && V > us)) continue;
    if (Math.log(V * invalpha / (a / (us * us) + b)) <= -lambda + k * loglam - LOG_FACT[k]) return k;
  }
}

export const RATE_WORLD = Object.freeze({
  lambdas: Object.freeze([2, 6, 10]),
  stayProb: 0.95,
  leaveProb: 0.05,
});

/** Same three-state hidden chain as PILOT-015; emission rate is multiplied by k. */
export function generateScaledThreeCounts(seed, { windows, k = 1, shiftDelta = 0, changeIndex = -1 }) {
  if (!(k > 0) || !Number.isFinite(k)) throw new Error('invalid rate multiplier');
  const uniform = mulberry32(seed);
  let state = Math.floor(uniform() * 3);
  const counts = new Uint16Array(windows);
  for (let t = 0; t < windows; t++) {
    if (t > 0 && uniform() >= RATE_WORLD.stayProb) {
      const jump = uniform();
      state = (state + (jump < 0.5 ? 1 : 2)) % 3;
    }
    const lambda = k * (RATE_WORLD.lambdas[state] + (t >= changeIndex ? shiftDelta : 0));
    counts[t] = poissonFast(uniform, lambda);
  }
  return counts;
}
