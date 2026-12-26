// Seeded two-state Markov-modulated Poisson streams for PILOT-005.
import { mulberry32, poissonKnuth, seedSetsAreDisjoint } from '../stat-sentinel/rng.mjs';

export const CORR_DOMAINS = Object.freeze({
  train: 0x51a7e101,
  test: 0x7e57b202,
  shift3: 0x7e57b203,
});

function mix(domain, index) {
  let x = (domain ^ Math.imul((index + 1) >>> 0, 0x9e3779b1)) >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d) >>> 0;
  x ^= x >>> 15;
  x = Math.imul(x, 0x846ca68b) >>> 0;
  x ^= x >>> 16;
  return x >>> 0;
}

export function buildCorrelatedSeedSets({ nTrain, nTest, nShift }) {
  const list = (domain, n) => Array.from({ length: n }, (_, i) => mix(domain, i));
  return {
    train: list(CORR_DOMAINS.train, nTrain),
    test: list(CORR_DOMAINS.test, nTest),
    shift3: list(CORR_DOMAINS.shift3, nShift),
  };
}

export { seedSetsAreDisjoint };

/** Hidden symmetric two-state chain; state ∈ {low, high}; counts ~ Poisson(rate + shift). */
export function generateCorrelatedCounts(seed, {
  windows, lambdaLow, lambdaHigh, stayProb, shiftDelta = 0, changeIndex = -1,
}) {
  const uniform = mulberry32(seed);
  let high = uniform() < 0.5;
  const counts = new Uint16Array(windows);
  for (let t = 0; t < windows; t++) {
    if (t > 0 && uniform() >= stayProb) high = !high;
    const base = high ? lambdaHigh : lambdaLow;
    const lambda = base + (t >= changeIndex ? shiftDelta : 0);
    counts[t] = poissonKnuth(uniform, lambda);
  }
  return counts;
}
