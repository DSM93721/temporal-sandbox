#!/usr/bin/env node
// PILOT-039: balanced six-fault batch exposing only the compact wake report to diagnostic agents.
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { FAULTS } from './sandbox-model.mjs';
import { buildChallengeArtifacts } from './make-challenge.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const sha256 = (text) => createHash('sha256').update(text).digest('hex');

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(0, i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function generateP39Batch() {
  const batchId = randomBytes(4).toString('hex');
  const dir = join(HERE, 'evidence', `p39-batch-${batchId}`);
  mkdirSync(dir, { recursive: true });
  const plan = shuffle([...FAULTS, ...FAULTS]);
  const cases = [];
  for (let i = 0; i < plan.length; i++) {
    const caseName = `case-${String(i + 1).padStart(2, '0')}`;
    const caseDir = join(dir, caseName);
    mkdirSync(caseDir, { recursive: true });
    const challengeId = randomBytes(8).toString('hex');
    const built = buildChallengeArtifacts(plan[i], challengeId);
    const report = JSON.parse(built.bundleText).wake_report;
    const wakeText = JSON.stringify(report);
    if (Buffer.byteLength(wakeText, 'utf8') > 512) throw new Error('wake report exceeds 512B');
    const keyPath = join(caseDir, 'hidden-key.json');
    const bundlePath = join(caseDir, 'bundle.json');
    const wakePath = join(caseDir, 'wake-only.json');
    writeFileSync(keyPath, built.keyText, 'utf8');
    writeFileSync(bundlePath, built.bundleText, 'utf8');
    writeFileSync(wakePath, wakeText, 'utf8');
    cases.push({
      case: caseName, challenge_id: challengeId,
      wake_path: wakePath, wake_bytes: Buffer.byteLength(wakeText, 'utf8'), wake_sha256: sha256(wakeText),
      bundle_path: bundlePath, bundle_sha256: sha256(built.bundleText),
      key_path: keyPath, key_sha256: sha256(built.keyText),
    });
  }
  const manifest = {
    schema: 'ts.p39-manifest.v0', batch_id: batchId, generated_at_utc: new Date().toISOString(),
    design: 'balanced 2 each of three standard faults, randomized order', case_count: cases.length, cases,
    note: 'manifest exposes no fault label; agents receive only wake-only.json, never bundle/key/telemetry',
  };
  const manifestPath = join(dir, 'manifest.json');
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  return { dir, manifestPath, manifest };
}

function main() {
  const { manifestPath, manifest } = generateP39Batch();
  console.log(JSON.stringify({ manifest_path: manifestPath, batch_id: manifest.batch_id,
    case_count: manifest.case_count, wake_bytes: manifest.cases.map((c) => c.wake_bytes),
    note: 'balanced faults randomly shuffled; labels not printed' }, null, 2));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
