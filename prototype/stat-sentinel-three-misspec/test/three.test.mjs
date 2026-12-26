import test from 'node:test';
import assert from 'node:assert/strict';
import { THREE_DOMAINS, buildThreeSeedSets, threeSeedSetsAreDisjoint, generateThreeCounts, THREE } from '../three-rng.mjs';

test('three-state streams are deterministic and seed domains disjoint', () => {
  const opts = { windows: 500, shiftDelta: 3, changeIndex: 250 };
  assert.deepEqual(Array.from(generateThreeCounts(THREE_DOMAINS.test, opts)), Array.from(generateThreeCounts(THREE_DOMAINS.test, opts)));
  const sets = buildThreeSeedSets({ nFit: 400, nTrain: 1500, nTest: 4000, nShift: 1000 });
  assert.equal(threeSeedSetsAreDisjoint(sets), true);
  assert.deepEqual(THREE.lambdas, [2, 6, 10]);
});

test('three-state normal world has mean≈6 and variance≈16.67; +3 raises mean to≈9', () => {
  const normal = generateThreeCounts(0x2468ace0, { windows: 300000 });
  let sum = 0, sq = 0;
  for (const x of normal) { sum += x; sq += x * x; }
  const mean = sum / normal.length, variance = sq / normal.length - mean * mean;
  assert.ok(mean > 5.8 && mean < 6.2, `mean=${mean}`);
  assert.ok(variance > 14.5 && variance < 19, `variance=${variance}`);
  const shifted = generateThreeCounts(0x2468ace0, { windows: 300000, shiftDelta: 3, changeIndex: 0 });
  let sumS = 0;
  for (const x of shifted) sumS += x;
  assert.ok(sumS / shifted.length > 8.7 && sumS / shifted.length < 9.3, `shift mean=${sumS / shifted.length}`);
});
