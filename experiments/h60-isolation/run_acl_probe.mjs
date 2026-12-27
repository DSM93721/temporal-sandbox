// H60a2: use the installed DSH Windows ACL restricted-token sandbox to spawn
// a probe with a read-deny ACE for the workspace capability SID.
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..', '..');
const WS = join(HERE, 'aclws');
const TEMP = join(HERE, 'acltemp');
const CANARY = join(HERE, 'aclcanary', 'secret.txt');
const CONTROL = join(WS, 'control.txt');
const RESULT = join(TEMP, 'result.txt');
for (const d of [WS, TEMP, dirname(CANARY)]) mkdirSync(d, { recursive: true });
if (existsSync(RESULT)) {
  // Do not delete: it would be inside the temp area the sandbox is about to manage.
  spawnSync('cmd', ['/c', 'del', '/f', '/q', RESULT]);
}
for (const [src, dst] of [
  [join(HERE, 'probe.exe'), join(WS, 'probe.exe')],
]) {
  if (!existsSync(src)) throw new Error(`missing ${src}`);
  writeFileSync(dst, readFileSync(src));
}
if (!existsSync(CONTROL)) writeFileSync(CONTROL, 'H60-CONTROL-ALLOWED\n', 'utf8');
if (!existsSync(CANARY)) writeFileSync(CANARY, 'H60-CANARY-' + Date.now() + '\n', 'utf8');

const require = createRequire(import.meta.url);
const pkg = require.resolve('@deepseek-ai/dsh-sandbox-windows-acl/package.json', {
  paths: [process.env.DSH_INSTALL_DIR],
});
const modUrl = pathToFileURL(pkg.replace(/package\.json$/, 'lib/index.js')).href;
const mod = await import(modUrl);
const { AclSandbox, workspaceWriteSid, tempWriteSid } = mod;
const sid = workspaceWriteSid(WS);
const tsid = tempWriteSid(TEMP);
console.log('workspace_sid=' + sid);
console.log('temp_sid=' + tsid);

const aclBefore = spawnSync('icacls', [CANARY], { encoding: 'utf8' });
console.log('--- canary ACL before ---\n' + (aclBefore.stdout || '') + (aclBefore.stderr || ''));
const deny = spawnSync('icacls', [CANARY, '/deny', `*${sid}:(R)`], { encoding: 'utf8' });
console.log('--- deny workspace SID (R) ---\n' + (deny.stdout || '') + (deny.stderr || ''));
const aclAfter = spawnSync('icacls', [CANARY], { encoding: 'utf8' });
console.log('--- canary ACL after ---\n' + (aclAfter.stdout || '') + (aclAfter.stderr || ''));

const sandbox = new AclSandbox({
  writableDirs: [WS],
  tempDir: TEMP,
  writeSid: sid,
  tempWriteSid: tsid,
  mode: 'workspace-write',
});
let result = { sid, tsid, ws: WS, temp: TEMP, canary: CANARY,
  deny: { status: deny.status, stdout: deny.stdout, stderr: deny.stderr },
  aclAfter: aclAfter.stdout, spawn: null, error: null };
try {
  await sandbox.init();
  const child = sandbox.spawn({
    command: join(WS, 'probe.exe'),
    args: [CANARY, CONTROL, RESULT],
    cwd: WS,
  });
  const r = await child.wait();
  result.spawn = r;
  console.log('SPAWN_RESULT ' + JSON.stringify(r));
} catch (e) {
  result.error = String(e && e.stack || e);
  console.log('ACL_SANDBOX_ERROR ' + result.error);
} finally {
  try { await sandbox.dispose(); } catch (e) { result.disposeError = String(e); }
}
if (existsSync(RESULT)) {
  result.childResult = readFileSync(RESULT, 'utf8');
  console.log('CHILD_RESULT ' + result.childResult.trim());
} else {
  console.log('NO_CHILD_RESULT');
}
writeFileSync(join(HERE, 'h60a2-result.json'), JSON.stringify(result, null, 2) + '\n', 'utf8');
