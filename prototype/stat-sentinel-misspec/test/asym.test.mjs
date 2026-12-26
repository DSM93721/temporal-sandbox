import test from 'node:test';
import assert from 'node:assert/strict';
import { ASYM_DOMAINS, buildAsymSeedSets, asymSeedSetsAreDisjoint, generateAsymCounts } from '../asym-rng.mjs';

test('asymmetric streams are deterministic', () => {
  const opts = { windows: 500, shiftDelta: 3, changeIndex: 250 };
  assert.deepEqual(Array.from(generateAsymCounts(ASYM_DOMAINS.test, opts)), Array.from(generateAsymCounts(ASYM_DOMAINS.test, opts)));
});

test('fit/train/test/shift seed domains are disjoint', () => {
  assert.equal(asymSeedSetsAreDisjoint(buildAsymSeedSets({ nFit: 400, nTrain: 1500, nTest: 4000, nShift: 1000 })), true);
});

test('asymmetric world matches marginal mean 6 and variance 15', () => {
  const counts = generateAsymCounts(0x1234abcd, { windows: 300000 });
  let sum = 0, sq = 0;
  for (const x of counts) { sum += x; sq += x * x; }
  const mean = sum / counts.length;
  const variance = sq / counts.length - mean * mean;
  assert.ok(mean > 5.8 && mean < 6.2, `mean=${mean}`);
  assert.ok(variance > 13 && variance < 17, `variance=${variance}`);
});

test('+3 shift raises marginal mean to about 9', () => {
  const counts = generateAsymCounts(0x1234abcd, { windows: 300000, shiftDelta: 3, changeIndex: 0 });
  let sum = 0;
  for (const x of counts) sum += x;
  assert.ok(sum / counts.length > 8.7 && sum / counts.length < 9.3, `mean=${sum / counts.length}`);
});
