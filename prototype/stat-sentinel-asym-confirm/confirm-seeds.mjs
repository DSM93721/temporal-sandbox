// PILOT-013: fresh disjoint seed domains for independent confirmation of the PILOT-012 pipeline.
export const CONFIRM_DOMAINS = Object.freeze({
  fit: 0x51a7e301,
  train: 0x51a7e302,
  test: 0x7e57c303,
  shift3: 0x7e57c304,
});

function mix(domain, index) {
  let x = (domain ^ Math.imul((index + 1) >>> 0, 0x9e3779b1)) >>> 0;
  x ^= x >>> 16; x = Math.imul(x, 0x7feb352d) >>> 0;
  x ^= x >>> 15; x = Math.imul(x, 0x846ca68b) >>> 0;
  x ^= x >>> 16;
  return x >>> 0;
}

export function buildConfirmSeedSets({ nFit, nTrain, nTest, nShift }) {
  const list = (domain, n) => Array.from({ length: n }, (_, i) => mix(domain, i));
  return {
    fit: list(CONFIRM_DOMAINS.fit, nFit),
    train: list(CONFIRM_DOMAINS.train, nTrain),
    test: list(CONFIRM_DOMAINS.test, nTest),
    shift3: list(CONFIRM_DOMAINS.shift3, nShift),
  };
}

export function confirmSeedSetsAreDisjoint(sets) {
  const seen = new Set();
  for (const list of Object.values(sets)) {
    for (const seed of list) {
      if (seen.has(seed)) return false;
      seen.add(seed);
    }
  }
  return true;
}
