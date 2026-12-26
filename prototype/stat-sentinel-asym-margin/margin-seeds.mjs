// PILOT-014: fresh seed domains for testing a stricter 0.5% training false-alarm target.
export const MARGIN_DOMAINS = Object.freeze({
  fit: 0x51a7e401,
  train: 0x51a7e402,
  test: 0x7e57c403,
  shift3: 0x7e57c404,
});

function mix(domain, index) {
  let x = (domain ^ Math.imul((index + 1) >>> 0, 0x9e3779b1)) >>> 0;
  x ^= x >>> 16; x = Math.imul(x, 0x7feb352d) >>> 0;
  x ^= x >>> 15; x = Math.imul(x, 0x846ca68b) >>> 0;
  x ^= x >>> 16;
  return x >>> 0;
}

export function buildMarginSeedSets({ nFit, nTrain, nTest, nShift }) {
  const list = (domain, n) => Array.from({ length: n }, (_, i) => mix(domain, i));
  return {
    fit: list(MARGIN_DOMAINS.fit, nFit),
    train: list(MARGIN_DOMAINS.train, nTrain),
    test: list(MARGIN_DOMAINS.test, nTest),
    shift3: list(MARGIN_DOMAINS.shift3, nShift),
  };
}

export function marginSeedSetsAreDisjoint(sets) {
  const seen = new Set();
  for (const list of Object.values(sets)) {
    for (const seed of list) {
      if (seen.has(seed)) return false;
      seen.add(seed);
    }
  }
  return true;
}
