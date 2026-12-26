// Deterministic seeded PRNG + Poisson counts for PILOT-002. Pure local computation.

export const DOMAINS = Object.freeze({
  trainBaseline: 0x51a7e001,
  testBaseline: 0x7e57b002,
  shift7: 0x7e57b107,
  shift8: 0x7e57b108,
  shift9: 0x7e57b109,
});

export function mixSeed(domain, index) {
  let x = (domain ^ Math.imul((index + 1) >>> 0, 0x9e3779b1)) >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d) >>> 0;
  x ^= x >>> 15;
  x = Math.imul(x, 0x846ca68b) >>> 0;
  x ^= x >>> 16;
  return x >>> 0;
}

export function mulberry32(seed) {
  let state = seed >>> 0;
  return function nextUniform() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function poissonKnuth(uniform, lambda) {
  const limit = Math.exp(-lambda);
  let product = 1;
  let count = 0;
  do {
    count++;
    product *= uniform();
    if (count > 1000) throw new Error('Poisson sampler exceeded safety bound');
  } while (product > limit);
  return count - 1;
}

export function generateCounts(seed, { windows, lambda0, shiftLambda = null, changeIndex = -1 }) {
  const uniform = mulberry32(seed);
  const counts = new Uint16Array(windows);
  for (let t = 0; t < windows; t++) {
    const lambda = shiftLambda !== null && t >= changeIndex ? shiftLambda : lambda0;
    counts[t] = poissonKnuth(uniform, lambda);
  }
  return counts;
}

export function buildSeedSets({ nTrain, nTest, nShift }) {
  const list = (domain, n) => Array.from({ length: n }, (_, i) => mixSeed(domain, i));
  return {
    trainBaseline: list(DOMAINS.trainBaseline, nTrain),
    testBaseline: list(DOMAINS.testBaseline, nTest),
    shift7: list(DOMAINS.shift7, nShift),
    shift8: list(DOMAINS.shift8, nShift),
    shift9: list(DOMAINS.shift9, nShift),
  };
}

export function seedSetsAreDisjoint(seedSets) {
  const seen = new Set();
  for (const seeds of Object.values(seedSets)) {
    for (const seed of seeds) {
      if (seen.has(seed)) return false;
      seen.add(seed);
    }
  }
  return true;
}
