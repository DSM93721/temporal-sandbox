// PILOT-024: true 4-state symmetric persistent Poisson HMM with effective-rate multiplier k.
import { mulberry32 } from '../stat-sentinel/rng.mjs';
import { poissonFast } from './rate-rng.mjs';

export const FOUR_WORLD = Object.freeze({
  lambdas: Object.freeze([2, 4, 7, 11]),
  stayProb: 0.95,
  leaveProb: 0.05,
});

export function generateScaledFourCounts(seed, { windows, k = 4, shiftDelta = 0, changeIndex = -1 }) {
  const uniform = mulberry32(seed);
  let state = Math.floor(uniform() * 4);
  const counts = new Uint16Array(windows);
  for (let t = 0; t < windows; t++) {
    if (t > 0 && uniform() >= FOUR_WORLD.stayProb) {
      const jump = uniform();
      state = (state + 1 + Math.min(2, Math.floor(jump * 3))) % 4;
    }
    const lambda = k * (FOUR_WORLD.lambdas[state] + (t >= changeIndex ? shiftDelta : 0));
    counts[t] = poissonFast(uniform, lambda);
  }
  return counts;
}
