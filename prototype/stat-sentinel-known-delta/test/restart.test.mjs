import test from 'node:test';
import assert from 'node:assert/strict';
import { knownDeltaCusums } from '../restart.mjs';
import { pairedEvidence } from '../evidence.mjs';
import { generateThreeCounts } from '../../stat-sentinel-three-misspec/three-rng.mjs';

const T = [[0.95, 0.025, 0.025], [0.025, 0.95, 0.025], [0.025, 0.025, 0.95]];
const model = { lambdas: [2, 6, 10], T };

test('continuous branch matches P17 known-delta evidence window by window', () => {
  const counts = generateThreeCounts(0x2468ace0, { windows: 1000, shiftDelta: 3, changeIndex: 700 });
  const ref = pairedEvidence(counts, model).known;
  const got = knownDeltaCusums(counts, model);
  for (let t = 0; t < counts.length; t++) assert.ok(Math.abs(got.ellContinuous[t] - ref[t]) < 1e-12, `t=${t}`);
});

test('disabling restart makes the reset arm identical to the continuous arm', () => {
  const counts = generateThreeCounts(0x13579bdf, { windows: 1000 });
  const got = knownDeltaCusums(counts, model, { restart: false });
  for (let t = 0; t < counts.length; t++) {
    assert.ok(Math.abs(got.ellReset[t] - got.ellContinuous[t]) < 1e-15);
    assert.ok(Math.abs(got.cusumReset[t] - got.cusumContinuous[t]) < 1e-15);
  }
});

test('whenever reset CUSUM is zero the next filter starts from the H0 posterior, not the old H1 posterior', () => {
  const counts = generateThreeCounts(0xabcdef01, { windows: 900 });
  const got = knownDeltaCusums(counts, model, { trackPosteriors: true });
  let sawZero = false, sawPositiveDifferFromH0 = false;
  for (let t = 0; t < counts.length; t++) {
    if (got.cusumReset[t] === 0) {
      sawZero = true;
      for (let j = 0; j < 3; j++) {
        assert.equal(got.postReset[3 * t + j], got.postH0[3 * t + j]);
        assert.ok(got.postReset[3 * t + j] >= 0);
      }
    } else {
      const d = Math.abs(got.postReset[3 * t] - got.postH0[3 * t]);
      if (d > 1e-12) sawPositiveDifferFromH0 = true;
    }
  }
  assert.equal(sawZero, true);
  assert.equal(sawPositiveDifferFromH0, true);
  assert.ok(Math.max(...got.cusumReset) < 1e3);
});
