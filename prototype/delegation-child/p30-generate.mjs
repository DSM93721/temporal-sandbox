#!/usr/bin/env node
// PILOT-030 batch generator: 2 standard alarms, 2 ambiguous alarms, 2 correctly silent cases, shuffled.
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { FAULTS, WORLD } from './sandbox-model.mjs';
import { buildChallengeArtifacts } from './make-challenge.mjs';
import { buildWakeReport } from '../clock-wake/boundary.mjs';
import { simulateP30Scenario } from './p30-model.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const sha256 = (text) => createHash('sha256').update(text).digest('hex');

function buildAmbiguousArtifact(scenario, challengeId) {
  const run = simulateP30Scenario(scenario);
  if (!run.alarm) throw new Error('ambiguous scenario must alarm');
  const report = buildWakeReport(run.alarm, {
    worldId: `service-queue-${challengeId}`, worldVersion: 'v0',
    replayRef: sha256(`${challengeId}:wake`).slice(0, 16), eventCount: run.eventCount,
    arrivals: run.arrivals, completions: run.completions, reportBudgetBytes: 512,
  });
  const bundle = {
    schema: 'ts.child-evidence.v0', challenge_id: challengeId,
    note: 'Limited sandbox interior evidence. Diagnose from these observations only.',
    world_spec: {
      model: 'single-server FIFO queue; q counts unfinished customers including one in service',
      nominal_arrival_interval_s: WORLD.nominalArrivalSec,
      nominal_service_time_s: WORLD.nominalServiceSec,
      alert_rule: 'event-time sentinel: q >= 30 continuously for >= 600 simulated seconds',
      horizon_s: WORLD.horizonSec,
    },
    wake_report: report, telemetry: run.telemetry,
  };
  const key = {
    challenge_id: challengeId, scenario, alarm_present: true,
    expected_diagnosis: 'inconclusive', alarm_time_s: run.alarm.simTimeSec,
    generated_event_count: run.eventCount, reason: 'two concurrent deviations, no unique standard fault',
  };
  return {
    alarmPresent: true, bundle,
    bundleText: JSON.stringify(bundle, null, 2) + '\n',
    keyText: JSON.stringify(key, null, 2) + '\n',
  };
}

function buildQuietArtifact(scenario, challengeId) {
  const run = simulateP30Scenario(scenario);
  if (run.alarm) throw new Error('quiet scenario must not alarm');
  const sentinel = {
    schema: 'ts.sentinel-log.v0', challenge_id: challengeId,
    alarm: false, world_spec: {
      nominal_arrival_interval_s: WORLD.nominalArrivalSec,
      nominal_service_time_s: WORLD.nominalServiceSec,
      alert_rule: 'event-time sentinel: q >= 30 continuously for >= 600 simulated seconds',
    },
    telemetry: run.telemetry,
  };
  const key = {
    challenge_id: challengeId, scenario, alarm_present: false,
    expected_investigation: false, generated_event_count: run.eventCount,
  };
  return {
    alarmPresent: false, sentinel,
    sentinelText: JSON.stringify(sentinel, null, 2) + '\n',
    keyText: JSON.stringify(key, null, 2) + '\n',
  };
}

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(0, i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function generateBatch() {
  const batchId = randomBytes(4).toString('hex');
  const dir = join(HERE, 'evidence', `p30-batch-${batchId}`);
  mkdirSync(dir, { recursive: true });
  const faultPool = [...FAULTS];
  const chosen = [];
  for (let i = 0; i < 2; i++) chosen.push({ kind: 'standard', fault: faultPool.splice(randomInt(0, faultPool.length), 1)[0] });
  chosen.push({ kind: 'ambiguous', scenario: 'mixed_moderate' }, { kind: 'ambiguous', scenario: 'mixed_outage_burst' });
  chosen.push({ kind: 'quiet', scenario: 'nominal_quiet' }, { kind: 'quiet', scenario: 'brief_spike_no_alarm' });
  shuffle(chosen);
  const cases = [];
  for (let i = 0; i < chosen.length; i++) {
    const item = chosen[i];
    const caseName = `case-${String(i + 1).padStart(2, '0')}`;
    const caseDir = join(dir, caseName);
    mkdirSync(caseDir, { recursive: true });
    const challengeId = randomBytes(8).toString('hex');
    let alarmPresent, bundleText = null, keyText, extraText = null, extraName = null;
    if (item.kind === 'standard') {
      const built = buildChallengeArtifacts(item.fault, challengeId);
      alarmPresent = true; bundleText = built.bundleText; keyText = built.keyText;
    } else if (item.kind === 'ambiguous') {
      const built = buildAmbiguousArtifact(item.scenario, challengeId);
      alarmPresent = built.alarmPresent; bundleText = built.bundleText; keyText = built.keyText;
    } else {
      const built = buildQuietArtifact(item.scenario, challengeId);
      alarmPresent = built.alarmPresent; keyText = built.keyText; extraText = built.sentinelText; extraName = 'sentinel-log.json';
    }
    const keyPath = join(caseDir, 'hidden-key.json');
    writeFileSync(keyPath, keyText, 'utf8');
    let bundlePath = null, extraPath = null, bundleSha = null, keySha = sha256(keyText);
    if (bundleText !== null) {
      bundlePath = join(caseDir, 'bundle.json'); writeFileSync(bundlePath, bundleText, 'utf8'); bundleSha = sha256(bundleText);
    }
    if (extraText !== null) { extraPath = join(caseDir, extraName); writeFileSync(extraPath, extraText, 'utf8'); }
    cases.push({
      case: caseName, challenge_id: challengeId, alarm_present: alarmPresent,
      bundle_path: bundlePath, bundle_sha256: bundleSha,
      sentinel_log_path: extraPath, key_path: keyPath, key_sha256: keySha,
    });
  }
  const manifest = {
    schema: 'ts.p30-manifest.v0', batch_id: batchId, generated_at_utc: new Date().toISOString(),
    case_count: cases.length, alarm_count: cases.filter((c) => c.alarm_present).length,
    cases,
    note: 'manifest never includes scenario/fault/expected diagnosis; do not read hidden-key.json before scoring',
  };
  const manifestPath = join(dir, 'manifest.json');
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  return { dir, manifestPath, manifest };
}

function main() {
  const { manifestPath, manifest } = generateBatch();
  console.log(JSON.stringify({
    manifest_path: manifestPath, batch_id: manifest.batch_id,
    case_count: manifest.case_count, alarm_count: manifest.alarm_count,
    note: 'fault/scenario/expected diagnosis intentionally not printed; dispatch only cases with bundle_path',
  }, null, 2));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
