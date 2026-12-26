// PILOT-034: alternative true 4-state persistent Poisson HMM worlds for generalization tests.
import { mulberry32 } from '../stat-sentinel/rng.mjs';
import { poissonFast } from '../stat-sentinel-known-delta/rate-rng.mjs';

export const P34_WORLDS = Object.freeze({
  G1: Object.freeze({ lambdas: Object.freeze([1.5, 4.5, 7.5, 10.5]), stayProb: 0.92, note: 'equal spacing 3, faster mixing' }),
  G2: Object.freeze({ lambdas: Object.freeze([2, 5, 9, 14]), stayProb: 0.95, note: 'unequal gaps 3/4/5; median gap 4 != true raw shift 3' }),
});

export function generateP34Counts(worldId, seed, { windows, k = 4, shiftDelta = 0, changeIndex = -1 }) {
  const world = P34_WORLDS[worldId];
  if (!world) throw new Error('unknown P34 world');
  const uniform = mulberry32(seed);
  let state = Math.floor(uniform() * 4);
  const counts = new Uint16Array(windows);
  for (let t = 0; t < windows; t++) {
    if (t > 0 && uniform() >= world.stayProb) {
      const jump = uniform();
      state = (state + 1 + Math.min(2, Math.floor(jump * 3))) % 4;
    }
    const lambda = k * (world.lambdas[state] + (t >= changeIndex ? shiftDelta : 0));
    counts[t] = poissonFast(uniform, lambda);
  }
  return counts;
}
