import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIRM_DOMAINS, buildConfirmSeedSets, confirmSeedSetsAreDisjoint } from '../confirm-seeds.mjs';
import { generateAsymCounts } from '../../stat-sentinel-misspec/asym-rng.mjs';

test('confirmation seed domains are deterministic and disjoint', () => {
  const a = buildConfirmSeedSets({ nFit: 400, nTrain: 1500, nTest: 4000, nShift: 1000 });
  const b = buildConfirmSeedSets({ nFit: 400, nTrain: 1500, nTest: 4000, nShift: 1000 });
  assert.deepEqual(a, b);
  assert.equal(confirmSeedSetsAreDisjoint(a), true);
  assert.equal(Object.keys(CONFIRM_DOMAINS).length, 4);
});

test('fresh seeds still generate the asymmetric world marginal mean≈6, variance≈15', () => {
  const counts = generateAsymCounts(CONFIRM_DOMAINS.test, { windows: 300000 });
  let sum = 0, sq = 0;
  for (const x of counts) { sum += x; sq += x * x; }
  const mean = sum / counts.length;
  const variance = sq / counts.length - mean * mean;
  assert.ok(mean > 5.8 && mean < 6.2, `mean=${mean}`);
  assert.ok(variance > 13 && variance < 17, `variance=${variance}`);
});
