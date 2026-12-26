#!/usr/bin/env node
// Generate one randomized hidden-fault challenge. The CLI intentionally never prints the fault.
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { FAULTS, WORLD, simulateFault } from './sandbox-model.mjs';
import { buildWakeReport } from '../clock-wake/boundary.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const sha256 = (text) => createHash('sha256').update(text).digest('hex');

export function buildChallengeArtifacts(fault, challengeId) {
  if (!FAULTS.includes(fault)) throw new Error('unknown fault');
  const run = simulateFault(fault);
  if (!run.alarm) throw new Error(`no alarm generated for ${fault}`);
  const report = buildWakeReport(run.alarm, {
    worldId: `service-queue-${challengeId}`,
    worldVersion: 'v0',
    replayRef: sha256(`${challengeId}:wake`).slice(0, 16),
    eventCount: run.eventCount,
    arrivals: run.arrivals,
    completions: run.completions,
    reportBudgetBytes: 512,
  });
  const bundle = {
    schema: 'ts.child-evidence.v0',
    challenge_id: challengeId,
    note: 'Limited sandbox interior evidence. Diagnose from these observations only.',
    world_spec: {
      model: 'single-server FIFO queue; q counts unfinished customers including one in service',
      nominal_arrival_interval_s: WORLD.nominalArrivalSec,
      nominal_service_time_s: WORLD.nominalServiceSec,
      alert_rule: 'event-time sentinel: q >= 30 continuously for >= 600 simulated seconds',
      horizon_s: WORLD.horizonSec,
    },
    wake_report: report,
    telemetry: run.telemetry,
  };
  const key = {
    challenge_id: challengeId,
    fault_type: fault,
    alarm_time_s: run.alarm.simTimeSec,
    generated_event_count: run.eventCount,
  };
  return { bundle, key, bundleText: JSON.stringify(bundle, null, 2) + '\n', keyText: JSON.stringify(key, null, 2) + '\n' };
}

function main() {
  const forcedIndex = process.argv.indexOf('--fault');
  const forced = forcedIndex >= 0 ? process.argv[forcedIndex + 1] : null;
  const fault = forced || FAULTS[randomInt(0, FAULTS.length)];
  if (!FAULTS.includes(fault)) throw new Error('unknown fault argument');
  const challengeId = randomBytes(8).toString('hex');
  const dir = join(HERE, 'evidence', `challenge-${challengeId}`);
  mkdirSync(dir, { recursive: true });
  const { bundleText, keyText } = buildChallengeArtifacts(fault, challengeId);
  const bundlePath = join(dir, 'bundle.json');
  const keyPath = join(dir, 'hidden-key.json');
  writeFileSync(bundlePath, bundleText, 'utf8');
  writeFileSync(keyPath, keyText, 'utf8');
  console.log(JSON.stringify({
    challenge_id: challengeId,
    bundle_path: bundlePath,
    bundle_sha256: sha256(bundleText),
    key_path: keyPath,
    key_sha256: sha256(keyText),
    note: 'Fault type deliberately not printed. Parent must not read bundle.json or hidden-key.json.',
  }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
