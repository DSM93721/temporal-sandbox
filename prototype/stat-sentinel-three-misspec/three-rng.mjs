// PILOT-015 second misspecification: three-state symmetric persistent Poisson emissions, fit with a two-state HMM.
import { mulberry32, poissonKnuth } from '../stat-sentinel/rng.mjs';

export const THREE_DOMAINS = Object.freeze({
  fit: 0x51a7e501,
  train: 0x51a7e502,
  test: 0x7e57c503,
  shift3: 0x7e57c504,
});
export const THREE = Object.freeze({
  lambdas: Object.freeze([2, 6, 10]),
  stayProb: 0.95,
  leaveProb: 0.05,
});

function mix(domain, index) {
  let x = (domain ^ Math.imul((index + 1) >>> 0, 0x9e3779b1)) >>> 0;
  x ^= x >>> 16; x = Math.imul(x, 0x7feb352d) >>> 0;
  x ^= x >>> 15; x = Math.imul(x, 0x846ca68b) >>> 0;
  x ^= x >>> 16;
  return x >>> 0;
}

export function buildThreeSeedSets({ nFit, nTrain, nTest, nShift }) {
  const list = (domain, n) => Array.from({ length: n }, (_, i) => mix(domain, i));
  return {
    fit: list(THREE_DOMAINS.fit, nFit),
    train: list(THREE_DOMAINS.train, nTrain),
    test: list(THREE_DOMAINS.test, nTest),
    shift3: list(THREE_DOMAINS.shift3, nShift),
  };
}

export function threeSeedSetsAreDisjoint(sets) {
  const seen = new Set();
  for (const list of Object.values(sets)) {
    for (const seed of list) {
      if (seen.has(seed)) return false;
      seen.add(seed);
    }
  }
  return true;
}

export function generateThreeCounts(seed, { windows, shiftDelta = 0, changeIndex = -1 }) {
  const uniform = mulberry32(seed);
  let state = Math.floor(uniform() * 3);
  const counts = new Uint16Array(windows);
  for (let t = 0; t < windows; t++) {
    if (t > 0 && uniform() >= THREE.stayProb) {
      // Leave to either of the other two states with equal conditional probability.
      const jump = uniform();
      state = (state + (jump < 0.5 ? 1 : 2)) % 3;
    }
    const lambda = THREE.lambdas[state] + (t >= changeIndex ? shiftDelta : 0);
    counts[t] = poissonKnuth(uniform, lambda);
  }
  return counts;
}
