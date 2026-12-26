import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG, DETECTOR_NAMES } from '../config.mjs';
import {
  DOMAINS, mixSeed, generateCounts, buildSeedSets, seedSetsAreDisjoint,
} from '../rng.mjs';
import {
  maxSingle, maxRollingZ, maxCusum, calibrateThreshold,
  firstSingleExceed, firstRollingZExceed, firstCusumExceed,
} from '../detectors.mjs';

test('seeded Poisson stream is reproducible', () => {
  const seed = mixSeed(DOMAINS.testBaseline, 0);
  const a = generateCounts(seed, { windows: 500, lambda0: CONFIG.lambda0 });
  const b = generateCounts(seed, { windows: 500, lambda0: CONFIG.lambda0 });
  assert.deepEqual(Array.from(a), Array.from(b));
});

test('training, held-out, and shift seed domains are disjoint', () => {
  const sets = buildSeedSets({
    nTrain: CONFIG.nTrain,
    nTest: CONFIG.nTest,
    nShift: CONFIG.nShift,
  });
  assert.equal(seedSetsAreDisjoint(sets), true);
});

test('Poisson sampler has empirical mean near lambda', () => {
  const counts = generateCounts(mixSeed(0x12345678, 9), { windows: 200000, lambda0: 6 });
  let sum = 0;
  for (const x of counts) sum += x;
  const mean = sum / counts.length;
  assert.ok(mean > 5.9 && mean < 6.1, `mean=${mean}`);
});

test('calibration uses strict > and respects allowed count', () => {
  const c = calibrateThreshold([1, 2, 3, 4, 5], 0.2);
  assert.equal(c.allowed, 1);
  assert.equal(c.threshold, 4);
  assert.equal(c.trainFalseAlarms, 1);
  assert.equal(c.trainFalseAlarmRate, 0.2);
});

test('sentinels fire on a sustained jump but not on constant baseline', () => {
  const baseline = new Uint16Array(200).fill(6);
  assert.equal(firstSingleExceed(baseline, 9), -1);
  assert.equal(firstRollingZExceed(baseline, 1, 6, Math.sqrt(6), 30), -1);
  assert.equal(firstCusumExceed(baseline, 10, 6, 1), -1);

  const shifted = new Uint16Array(200).fill(6);
  for (let i = 100; i < shifted.length; i++) shifted[i] = 12;
  assert.equal(firstSingleExceed(shifted, 9), 100);
  assert.equal(firstCusumExceed(shifted, 10, 6, 1), 102);
  const rollingFirst = firstRollingZExceed(shifted, 4, 6, Math.sqrt(6), 30);
  assert.ok(rollingFirst >= 100 && rollingFirst < 130);
  assert.equal(maxSingle(shifted), 12);
  assert.ok(maxRollingZ(shifted, 6, Math.sqrt(6), 30) > 0);
  assert.ok(maxCusum(shifted, 6, 1) > 0);
});

test('detector names match the frozen candidate list', () => {
  assert.deepEqual(DETECTOR_NAMES, ['single', 'rolling', 'cusum']);
});
