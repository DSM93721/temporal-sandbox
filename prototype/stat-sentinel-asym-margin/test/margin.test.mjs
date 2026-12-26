import test from 'node:test';
import assert from 'node:assert/strict';
import { MARGIN_DOMAINS, buildMarginSeedSets, marginSeedSetsAreDisjoint } from '../margin-seeds.mjs';
import { generateAsymCounts } from '../../stat-sentinel-misspec/asym-rng.mjs';

test('margin seed domains are deterministic and disjoint', () => {
  const a = buildMarginSeedSets({ nFit: 400, nTrain: 1500, nTest: 4000, nShift: 1000 });
  assert.deepEqual(a, buildMarginSeedSets({ nFit: 400, nTrain: 1500, nTest: 4000, nShift: 1000 }));
  assert.equal(marginSeedSetsAreDisjoint(a), true);
  assert.equal(Object.keys(MARGIN_DOMAINS).length, 4);
});

test('fresh margin seeds generate the same asymmetric marginal moments', () => {
  const counts = generateAsymCounts(MARGIN_DOMAINS.test, { windows: 300000 });
  let sum = 0, sq = 0;
  for (const x of counts) { sum += x; sq += x * x; }
  const mean = sum / counts.length, variance = sq / counts.length - mean * mean;
  assert.ok(mean > 5.8 && mean < 6.2, `mean=${mean}`);
  assert.ok(variance > 13 && variance < 17, `variance=${variance}`);
});
