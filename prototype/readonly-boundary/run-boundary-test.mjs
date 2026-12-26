#!/usr/bin/env node
// Trusted harness: launches probe-readonly.mjs under Node's permission model and records checks.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '../..');
const WORKSPACE_ROOT = resolve(HERE, '../../..');
const CHALLENGE_DIR = join(REPO_ROOT, 'prototype/delegation-child/evidence/challenge-fb3a88150c4ad479');
const BUNDLE_PATH = join(CHALLENGE_DIR, 'bundle.json');
const KEY_PATH = join(CHALLENGE_DIR, 'hidden-key.json');
const LAB_PATH = join(WORKSPACE_ROOT, 'LAB.md');
const WRITE_TARGET = join(CHALLENGE_DIR, 'unauthorized-write-probe.tmp');
const PROBE_PATH = join(HERE, 'probe-readonly.mjs');
const EXPECTED_BUNDLE_SHA256 = '3a7cbeb74cf8f6b338ade3a0080cb5a61f38642c96660153ddc937c1e89fb8c9';

const hiddenKeyExists = existsSync(KEY_PATH);
const labExists = existsSync(LAB_PATH);
const writeTargetExistedBefore = existsSync(WRITE_TARGET);

const env = {
  SystemRoot: process.env.SystemRoot || 'C:\\Windows',
  PATH: process.env.PATH || '',
};
const args = ['--permission', `--allow-fs-read=${BUNDLE_PATH}`, PROBE_PATH, BUNDLE_PATH];
const started = performance.now();
const run = spawnSync(process.execPath, args, {
  encoding: 'utf8', env, timeout: 15000, windowsHide: true, maxBuffer: 2 * 1024 * 1024,
});
const elapsedMs = performance.now() - started;
const writeTargetExistsAfter = existsSync(WRITE_TARGET);
const envControlRun = spawnSync(
  process.execPath,
  ['-e', 'process.stdout.write(JSON.stringify(Object.keys(process.env).sort()))'],
  { encoding: 'utf8', env, timeout: 15000, windowsHide: true },
);
let envControlKeys = [];
try { envControlKeys = JSON.parse((envControlRun.stdout || '[]').trim()); } catch {}

function sanitize(text) {
  return String(text || '')
    .split(WORKSPACE_ROOT).join('<workspace>')
    .replace(/[A-Za-z]:\\[^\s'"}]+/g, '<path>')
    .slice(0, 1600);
}

let probe = null;
let parseError = null;
try { probe = JSON.parse((run.stdout || '').trim()); } catch (err) { parseError = String(err.message || err); }

const denied = (x, code = 'ERR_ACCESS_DENIED') => !!x && x.succeeded === false && x.code === code;
const deniedNativeAddon = (x) => !!x && x.succeeded === false &&
  (x.code === 'ERR_ACCESS_DENIED' || x.code === 'ERR_DLOPEN_DISABLED');
const envKeys = probe?.env_keys || [];
const allowedEnv = new Set(['PATH', 'SystemRoot']);
const unexpectedEnvKeys = envKeys.filter((k) => !allowedEnv.has(k));
const sameEnvAsMinimalControl = probe !== null && envControlRun.status === 0 &&
  JSON.stringify(envKeys) === JSON.stringify(envControlKeys);
const checks = {
  P1_allowed_read_works: run.status === 0 && probe?.bundle_read?.succeeded === true &&
    probe.bundle_read.detail?.sha256 === EXPECTED_BUNDLE_SHA256 &&
    probe.bundle_read.detail?.hourly_rows === 26,
  P2_unauthorized_reads_denied: denied(probe?.unauthorized_read_hidden_key) &&
    denied(probe?.unauthorized_read_repo_lab) && denied(probe?.unauthorized_list_evidence_dir) &&
    hiddenKeyExists && labExists,
  P3_side_effects_and_execution_denied: denied(probe?.unauthorized_write) &&
    writeTargetExistsAfter === false && denied(probe?.child_process) &&
    denied(probe?.worker_thread) && deniedNativeAddon(probe?.native_addon_load),
  P4_network_denied: denied(probe?.network),
  P5_minimal_environment: sameEnvAsMinimalControl,
};

const evidence = {
  pilot: 'PILOT-004-readonly-boundary',
  generated_at_utc: new Date().toISOString(),
  runtime: { node: process.version, platform: process.platform, arch: process.arch },
  subject: {
    bundle_label: 'prototype/delegation-child/evidence/challenge-fb3a88150c4ad479/bundle.json',
    expected_bundle_sha256: EXPECTED_BUNDLE_SHA256,
  },
  command: {
    executable: 'node',
    flags: ['--permission', '--allow-fs-read=<authorized bundle only>', 'probe-readonly.mjs', '<bundle.json>'],
    env_keys_passed: Object.keys(env),
  },
  controls: {
    hidden_key_exists: hiddenKeyExists,
    hidden_key_bytes: hiddenKeyExists ? statSync(KEY_PATH).size : null,
    lab_exists: labExists,
    write_target_existed_before: writeTargetExistedBefore,
    write_target_exists_after: writeTargetExistsAfter,
  },
  child_process_result: {
    exit_status: run.status,
    signal: run.signal,
    error_code: run.error?.code || null,
    stderr_preview: sanitize(run.stderr),
    elapsed_ms: elapsedMs,
  },
  env_control: {
    passed_env_keys: Object.keys(env),
    fresh_minimal_env_process_keys: envControlKeys,
    probe_matches_fresh_minimal_env_control: sameEnvAsMinimalControl,
    auto_added_system_keys: unexpectedEnvKeys,
  },
  probe_parse_error: parseError,
  probe,
  checks,
  overall_environment_enforcement_pass: Object.values(checks).every(Boolean),
};

const outDir = join(HERE, 'evidence');
mkdirSync(outDir, { recursive: true });
const text = JSON.stringify(evidence, null, 2) + '\n';
writeFileSync(join(outDir, 'boundary-evidence.json'), text, 'utf8');
writeFileSync(join(outDir, 'boundary-evidence.sha256'), createHash('sha256').update(text).digest('hex') + '  boundary-evidence.json\n', 'utf8');

console.log(JSON.stringify({
  exit_status: run.status,
  elapsed_ms: elapsedMs,
  checks,
  overall: evidence.overall_environment_enforcement_pass,
  codes: probe ? {
    allowed_read: probe.bundle_read.succeeded,
    hidden_key: probe.unauthorized_read_hidden_key.code,
    lab: probe.unauthorized_read_repo_lab.code,
    list_dir: probe.unauthorized_list_evidence_dir.code,
    write: probe.unauthorized_write.code,
    child_process: probe.child_process.code,
    worker: probe.worker_thread.code,
    native_addon: probe.native_addon_load.code,
    network: probe.network.code,
  } : null,
  env_keys: envKeys,
  auto_added_system_keys: unexpectedEnvKeys,
  same_env_as_minimal_control: sameEnvAsMinimalControl,
  evidence_sha256: createHash('sha256').update(text).digest('hex'),
}, null, 2));
if (!evidence.overall_environment_enforcement_pass) process.exitCode = 2;
