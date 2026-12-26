// PILOT-011 misspecified world: asymmetric persistence, but marginal mean 6 and variance 15.
import { mulberry32, poissonKnuth } from '../stat-sentinel/rng.mjs';

export const ASYM_DOMAINS = Object.freeze({
  fit: 0x51a7e201,
  train: 0x51a7e202,
  test: 0x7e57c203,
  shift3: 0x7e57c204,
});
export const ASYM = Object.freeze({
  lambdaLow: 5,
  lambdaHigh: 15,
  probLowToHigh: 0.01,
  probHighToLow: 0.09,
});

function mix(domain, index) {
  let x = (domain ^ Math.imul((index + 1) >>> 0, 0x9e3779b1)) >>> 0;
  x ^= x >>> 16; x = Math.imul(x, 0x7feb352d) >>> 0;
  x ^= x >>> 15; x = Math.imul(x, 0x846ca68b) >>> 0;
  x ^= x >>> 16;
  return x >>> 0;
}

export function buildAsymSeedSets({ nFit, nTrain, nTest, nShift }) {
  const list = (domain, n) => Array.from({ length: n }, (_, i) => mix(domain, i));
  return {
    fit: list(ASYM_DOMAINS.fit, nFit),
    train: list(ASYM_DOMAINS.train, nTrain),
    test: list(ASYM_DOMAINS.test, nTest),
    shift3: list(ASYM_DOMAINS.shift3, nShift),
  };
}

export function asymSeedSetsAreDisjoint(sets) {
  const seen = new Set();
  for (const list of Object.values(sets)) {
    for (const seed of list) {
      if (seen.has(seed)) return false;
      seen.add(seed);
    }
  }
  return true;
}

export function generateAsymCounts(seed, {
  windows, lambdaLow = ASYM.lambdaLow, lambdaHigh = ASYM.lambdaHigh,
  probLowToHigh = ASYM.probLowToHigh, probHighToLow = ASYM.probHighToLow,
  shiftDelta = 0, changeIndex = -1,
}) {
  const uniform = mulberry32(seed);
  const stationaryHigh = probLowToHigh / (probLowToHigh + probHighToLow);
  let high = uniform() < stationaryHigh;
  const counts = new Uint16Array(windows);
  for (let t = 0; t < windows; t++) {
    if (t > 0) {
      if (high) { if (uniform() < probHighToLow) high = false; }
      else if (uniform() < probLowToHigh) high = true;
    }
    const lambda = (high ? lambdaHigh : lambdaLow) + (t >= changeIndex ? shiftDelta : 0);
    counts[t] = poissonKnuth(uniform, lambda);
  }
  return counts;
}
