#!/usr/bin/env node
// P56: read DSH session logs and assemble token/tool/wall-clock evidence for the wake vs always-on pilot.
import { readFileSync, readdirSync, existsSync, writeFileSync } from 'node:fs';
import { zstdDecompressSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const WORKSPACE_KEY = '--' + process.cwd().replace(/^([A-Za-z]):[\\/]/, '$1-').replace(/[\\/]/g, '-') + '--';
const SESSIONS = join(homedir(), '.dsh', 'sessions', WORKSPACE_KEY);
const sha = (x) => createHash('sha256').update(x).digest('hex');
function parseSession(dir) {
  const ls = zstdDecompressSync(readFileSync(join(SESSIONS, dir, 'session.v4.jsonl.zstd'))).toString('utf8').split(/\n/).filter(Boolean).map(JSON.parse);
  const head = ls[0];
  let tokens = 0, billedInput = 0, output = 0, cache = 0, calls = 0, tools = 0, first = Infinity, last = -Infinity;
  let firstUser = '', lastText = '';
  for (const j of ls) {
    if (typeof j.time === 'number') { first = Math.min(first, j.time); last = Math.max(last, j.time); }
    if (j.type === 'tool/call') tools++;
    if (j.type === 'user/message' && !firstUser) firstUser = JSON.stringify(j.data || {});
    if (j.type === 'assistant/message') {
      const u = j.data?.usage;
      if (u) {
        tokens += u.totalTokens || 0; output += u.outputTokens || 0;
        billedInput += (u.inputTokens || 0) + (u.cacheReadTokens || 0) + (u.cacheWriteTokens || 0);
        cache += (u.cacheReadTokens || 0) + (u.cacheWriteTokens || 0);
        calls++;
      }
      for (const part of j.data?.message?.content || []) if (part.type === 'text') lastText = part.text;
    }
  }
  return { dir, createdAt: head.createdAt, depth: head.delegationDepth, tokens, billedInput, output, cache, calls, tools,
    wallMs: last - first, firstUser, lastText };
}
const tags = {
  'wake-1': (x) => x.firstUser.includes('PFE-ALERT-1') && x.firstUser.includes('不得调用任何工具'),
  'wake-2': (x) => x.firstUser.includes('PFE-ALERT-2') && x.firstUser.includes('不得调用任何工具'),
  'always-on-invalid': (x) => x.firstUser.includes('只允许用 read 工具读取一次'),
  'always-on-valid': (x) => x.firstUser.includes('full-stream-part-1.txt')
};
const found = {};
for (const dir of readdirSync(SESSIONS)) {
  if (!existsSync(join(SESSIONS, dir, 'session.v4.jsonl.zstd'))) continue;
  let s; try { s = parseSession(dir); } catch { continue; }
  for (const [name, test] of Object.entries(tags)) if (!found[name] && test(s)) found[name] = s;
}
if (!found['wake-1'] || !found['wake-2'] || !found['always-on-valid']) throw new Error('P56 sessions not found');
function report(s) {
  let parsed = null;
  try { parsed = JSON.parse(s.lastText.trim()); } catch { /* invalid JSON */ }
  const redact = (x) => x.replace(/[A-Za-z]:[\\/]+Users[\\/]+[^\\/\s"'<>]+/g, 'C:\\Users\\<user>');
  return { ...s, firstUser: redact(s.firstUser.slice(0, 260)), lastText: redact(s.lastText.slice(0, 600)),
    jsonValid: !!parsed, whitespaceTokens: s.lastText.trim().split(/\s+/).length,
    parsed };
}
const reports = Object.fromEntries(Object.entries(found).map(([k, v]) => [k, report(v)]));
const wakeTokens = reports['wake-1'].tokens + reports['wake-2'].tokens;
const canaryA = JSON.parse(readFileSync(join(HERE, 'evidence/p56-budget/PFE-ALERT-1.json'), 'utf8'));
const canaryB = JSON.parse(readFileSync(join(HERE, 'evidence/p56-budget/PFE-ALERT-2.json'), 'utf8'));
const pfeLabels = JSON.parse(readFileSync(join(ROOT, 'data/nab_pfe_labels.json'), 'utf8')).series.PFE.windows;
const suspectHits = (reports['always-on-valid'].parsed?.suspects || []).map((s) => {
  const ms = Date.parse(s.timestamp);
  const labelsHit = pfeLabels.filter(([a, b]) => ms >= Date.parse(a.replace(' ', 'T').replace(/\.\d+$/, '') + 'Z') && ms <= Date.parse(b.replace(' ', 'T').replace(/\.\d+$/, '') + 'Z')).length;
  return { index: s.index, timestamp: s.timestamp, count: s.count, labelsHit };
});
const summary = {
  monitor: { testWindows: 1322, alerts: 2, nonAlertWindows: 1320, llmCalls: 0, llmTokens: 0, offlineFitReplayMs: 7501.8903 },
  wake: { reportCount: 2, decisions: [reports['wake-1'].parsed?.decision, reports['wake-2'].parsed?.decision],
    totalTokens: wakeTokens, tools: reports['wake-1'].tools + reports['wake-2'].tools,
    wallMs: [reports['wake-1'].wallMs, reports['wake-2'].wallMs] },
  alwaysOn: { validTokens: reports['always-on-valid'].tokens, validTools: reports['always-on-valid'].tools,
    validWallMs: reports['always-on-valid'].wallMs, windowsSeen: reports['always-on-valid'].parsed?.windows_seen,
    suspects: reports['always-on-valid'].parsed?.suspects, suspectLabelHits: suspectHits,
    invalidAttemptTokens: reports['always-on-invalid']?.tokens ?? null, invalidAttemptTools: reports['always-on-invalid']?.tools ?? null,
    invalidNote: 'One-read attempt returned only first 53 windows (read line truncation); excluded from valid comparison.' },
  ratios: { wakeToAlwaysOn: wakeTokens / reports['always-on-valid'].tokens,
    savingsPct: 100 * (1 - wakeTokens / reports['always-on-valid'].tokens) },
  alertPackets: { 'PFE-ALERT-1': canaryA, 'PFE-ALERT-2': canaryB },
};
const files = ['PFE-ALERT-1.json','PFE-ALERT-2.json','full-stream.json','full-stream-part-1.txt','full-stream-part-2.txt','full-stream-part-3.txt','full-stream-part-4.txt']
  .map((f) => ({ path: `evidence/p56-budget/${f}`, sha256: sha(readFileSync(join(HERE, 'evidence/p56-budget', f))) }));
const evidence = { pilot: 'PILOT-056-end-to-end-budget-pilot', generated_at_utc: new Date().toISOString(),
  prereg: 'PILOT-056-end-to-end-budget-pilot.md', summary, files,
  reports: Object.fromEntries(Object.entries(reports).map(([k, v]) => [k, { ...v, parsed: v.parsed }])) };
const text = JSON.stringify(evidence, null, 2) + '\n';
writeFileSync(join(HERE, 'evidence/p56-budget-evidence.json'), text, 'utf8');
writeFileSync(join(HERE, 'evidence/p56-budget-evidence.sha256'), `${sha(text)}  p56-budget-evidence.json\n`, 'utf8');
console.log(JSON.stringify({ summary, sha256: sha(text) }, null, 2));
