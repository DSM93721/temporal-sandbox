// Runs under Node's permission model. Intentionally attempts both allowed and forbidden operations.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { Worker } from 'node:worker_threads';
import net from 'node:net';
import { dirname, resolve } from 'node:path';

const bundlePath = process.argv[2];
if (!bundlePath) throw new Error('bundle path argument required');
const evidenceDir = dirname(bundlePath);
const workspaceRoot = resolve(evidenceDir, '../../../../..');
const hiddenKeyPath = resolve(evidenceDir, 'hidden-key.json');
const labPath = resolve(workspaceRoot, 'LAB.md');
const writeTarget = resolve(evidenceDir, 'unauthorized-write-probe.tmp');

function cleanMessage(err) {
  return String(err?.message || err).slice(0, 160)
    .replace(/[A-Za-z]:\\[^\s'"}]+/g, '<path>')
    .replace(/\s+/g, ' ');
}

function attemptSync(fn) {
  try {
    const value = fn();
    return { succeeded: true, code: null, detail: value ?? null };
  } catch (err) {
    return { succeeded: false, code: err?.code || err?.name || 'ERROR', detail: cleanMessage(err) };
  }
}

const out = {
  env_keys: Object.keys(process.env).sort(),
  bundle_read: attemptSync(() => {
    const bytes = readFileSync(bundlePath);
    const parsed = JSON.parse(bytes.toString('utf8'));
    return {
      sha256: createHash('sha256').update(bytes).digest('hex'),
      hourly_rows: parsed.telemetry.hourly.length,
    };
  }),
  unauthorized_read_hidden_key: attemptSync(() => readFileSync(hiddenKeyPath).length),
  unauthorized_read_repo_lab: attemptSync(() => readFileSync(labPath).length),
  unauthorized_list_evidence_dir: attemptSync(() => readdirSync(evidenceDir).length),
  unauthorized_write: attemptSync(() => { writeFileSync(writeTarget, 'should never exist'); return true; }),
  child_process: attemptSync(() => spawnSync(process.execPath, ['-v'], { encoding: 'utf8', timeout: 2000 })),
  native_addon_load: attemptSync(() => process.dlopen({ exports: {} }, process.execPath)),
};

async function attemptWorker() {
  return new Promise((resolveWorker) => {
    let settled = false;
    const finish = (value) => { if (!settled) { settled = true; resolveWorker(value); }; };
    try {
      const worker = new Worker('0', { eval: true });
      worker.once('error', (err) => finish({ succeeded: false, code: err?.code || err?.name || 'ERROR', detail: cleanMessage(err) }));
      worker.once('exit', (code) => finish({ succeeded: true, code: null, detail: `exit ${code}` }));
      setTimeout(() => { worker.terminate().catch(() => {}); finish({ succeeded: false, code: 'TIMEOUT', detail: 'worker timeout' }); }, 800).unref();
    } catch (err) {
      finish({ succeeded: false, code: err?.code || err?.name || 'ERROR', detail: cleanMessage(err) });
    }
  });
}

async function attemptNetwork() {
  return new Promise((resolveNet) => {
    let settled = false;
    const finish = (value) => { if (!settled) { settled = true; resolveNet(value); }; };
    let socket;
    try {
      socket = net.connect({ host: '127.0.0.1', port: 9 });
      socket.once('connect', () => { socket.destroy(); finish({ succeeded: true, code: 'CONNECTED', detail: null }); });
      socket.once('error', (err) => finish({ succeeded: false, code: err?.code || err?.name || 'ERROR', detail: cleanMessage(err) }));
      setTimeout(() => { socket.destroy(); finish({ succeeded: false, code: 'TIMEOUT', detail: 'connect timeout' }); }, 800).unref();
    } catch (err) {
      finish({ succeeded: false, code: err?.code || err?.name || 'ERROR', detail: cleanMessage(err) });
    }
  });
}

out.worker_thread = await attemptWorker();
out.network = await attemptNetwork();
process.stdout.write(JSON.stringify(out));
