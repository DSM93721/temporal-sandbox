#!/usr/bin/env node
// H59b: independently assemble subagent token/tool/wall evidence from DSH logs.
import { readFileSync, readdirSync, existsSync, writeFileSync } from 'node:fs';
import { zstdDecompressSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';

const HERE = dirname(fileURLToPath(import.meta.url));
const root = join(HERE, '..', '..');
const key = '--' + process.cwd().replace(/^([A-Za-z]):[\\/]/, '$1-').replace(/[\\/]/g, '-') + '--';
const SESSIONS = join(homedir(), '.dsh', 'sessions', key);
const sha = (b) => createHash('sha256').update(b).digest('hex');

function parseSession(dir) {
  const ls = zstdDecompressSync(readFileSync(join(SESSIONS, dir, 'session.v4.jsonl.zstd')))
    .toString('utf8').split(/\n/).filter(Boolean).map(JSON.parse);
  const head = ls[0];
  let tokens = 0, billedInput = 0, output = 0, cache = 0, calls = 0, tools = 0;
  let first = Infinity, last = -Infinity, firstUser = '', lastText = '';
  for (const j of ls) {
    if (typeof j.time === 'number') { first = Math.min(first, j.time); last = Math.max(last, j.time); }
    if (j.type === 'tool/call') tools++;
    if (j.type === 'user/message' && !firstUser) firstUser = JSON.stringify(j.data || {});
    if (j.type === 'assistant/message') {
      const u = j.data?.usage;
      if (u) {
        tokens += u.totalTokens || 0;
        output += u.outputTokens || 0;
        billedInput += (u.inputTokens || 0) + (u.cacheReadTokens || 0) + (u.cacheWriteTokens || 0);
        cache += (u.cacheReadTokens || 0) + (u.cacheWriteTokens || 0);
        calls++;
      }
      for (const part of j.data?.message?.content || []) if (part.type === 'text') lastText = part.text;
    }
  }
  return { dir, createdAt: head.createdAt, depth: head.delegationDepth, tokens, billedInput, output, cache,
    calls, tools, wallMs: last - first, firstUser, lastText };
}

const tags = {
  'wake-a': 'H59B-WAKE-A', 'wake-b': 'H59B-WAKE-B', 'wake-c': 'H59B-WAKE-C',
  'wake-d': 'H59B-WAKE-D', 'batch': 'H59B-BATCH',
};
const found = {};
for (const dir of readdirSync(SESSIONS)) {
  if (!existsSync(join(SESSIONS, dir, 'session.v4.jsonl.zstd'))) continue;
  let s; try { s = parseSession(dir); } catch { continue; }
  for (const [name, tag] of Object.entries(tags)) {
    if (!found[name] && s.firstUser.includes(tag)) found[name] = s;
  }
}
for (const name of Object.keys(tags)) if (!found[name]) throw new Error('missing session ' + name);

const hidden = JSON.parse(readFileSync(join(HERE, 'out', 'pilot-hidden-labels.json'), 'utf8'));
const truth = Object.fromEntries(hidden.items.map((x) => [x.packet_id, x.correct_decision]));
function parseJson(s) {
  const t = s.trim().replace(/^```(?:json)?\s*/, '').replace(/\s*```$/, '');
  try { return JSON.parse(t); } catch { return null; }
}
const reports = {};
for (const [name, s] of Object.entries(found)) {
  const parsed = parseJson(s.lastText);
  const safe = { ...s, lastText: s.lastText.slice(0, 1200), firstUser: s.firstUser.slice(0, 260), parsed };
  reports[name] = safe;
}
const wakeNames = ['wake-a', 'wake-b', 'wake-c', 'wake-d'];
const wakeItems = wakeNames.map((name) => {
  const s = reports[name];
  const id = name.slice(-1).toUpperCase();
  const decision = s.parsed?.decision;
  const ev = Array.isArray(s.parsed?.evidence) ? s.parsed.evidence : [];
  return {
    id, decision, correct: decision === truth[id],
    confidence: s.parsed?.confidence ?? null,
    evidenceCount: ev.length,
    numericEvidenceCount: ev.filter((x) => /\d/.test(String(x))).length,
    jsonValid: !!s.parsed, tools: s.tools, tokens: s.tokens, wallMs: s.wallMs,
  };
});
const batch = reports.batch;
const batchParsed = Array.isArray(batch.parsed) ? batch.parsed : [];
const batchItems = batchParsed.map((x) => {
  const id = x.packet_id;
  const ev = Array.isArray(x.evidence) ? x.evidence : [];
  return {
    id, decision: x.decision, correct: x.decision === truth[id],
    confidence: x.confidence ?? null, evidenceCount: ev.length,
    numericEvidenceCount: ev.filter((e) => /\d/.test(String(e))).length,
  };
});
const monitorOnlyItems = ['A', 'B', 'C', 'D'].map((id) => ({
  id, decision: 'ESCALATE', correct: 'ESCALATE' === truth[id],
}));
const wakeTokens = wakeNames.reduce((a, n) => a + reports[n].tokens, 0);
const wakeTools = wakeNames.reduce((a, n) => a + reports[n].tools, 0);
const wakeCorrect = wakeItems.filter((x) => x.correct).length;
const batchCorrect = batchItems.filter((x) => x.correct).length;
const monitorCorrect = monitorOnlyItems.filter((x) => x.correct).length;
const audit = {
  pilot: 'H59b-bounded-investigation-pilot',
  generated_at_utc: new Date().toISOString(),
  hiddenLabelsSha256: sha(readFileSync(join(HERE, 'out', 'pilot-hidden-labels.json'))),
  sessions: Object.fromEntries(Object.entries(reports).map(([k, v]) => [k, {
    dir: v.dir, createdAt: v.createdAt, tokens: v.tokens, billedInput: v.billedInput,
    output: v.output, cache: v.cache, calls: v.calls, tools: v.tools, wallMs: v.wallMs,
    jsonValid: !!v.parsed, parsed: v.parsed,
  }])),
  arms: {
    wake_per_alarm: { tokens: wakeTokens, tools: wakeTools, correct: wakeCorrect, n: 4,
      items: wakeItems, jsonValid: wakeItems.every((x) => x.jsonValid),
      numericEvidenceOk: wakeItems.every((x) => x.numericEvidenceCount >= 2),
      wallMsSum: wakeNames.reduce((a, n) => a + reports[n].wallMs, 0),
    },
    batch: { tokens: batch.tokens, tools: batch.tools, correct: batchCorrect, n: 4,
      items: batchItems, jsonValid: Array.isArray(batch.parsed),
      numericEvidenceOk: batchItems.length === 4 && batchItems.every((x) => x.numericEvidenceCount >= 2),
      wallMs: batch.wallMs,
    },
    monitor_only: { tokens: 0, tools: 0, correct: monitorCorrect, n: 4, items: monitorOnlyItems },
  },
  decision: {
    anyLlmBeatsMonitorOnly: wakeCorrect > monitorCorrect || batchCorrect > monitorCorrect,
    batchCheaperOrEqualWithSameQuality: batch.tokens <= wakeTokens && batchCorrect >= wakeCorrect,
  },
  budget: { limitTokens: 150000, subagentTotalTokens: wakeTokens + batch.tokens,
    withinBudget: wakeTokens + batch.tokens <= 150000 },
};
const out = JSON.stringify(audit, null, 2) + '\n';
writeFileSync(join(HERE, 'out', 'pilot-audit.json'), out, 'utf8');
console.log(JSON.stringify({ arms: {
  wake: { tokens: wakeTokens, tools: wakeTools, correct: wakeCorrect },
  batch: { tokens: batch.tokens, tools: batch.tools, correct: batchCorrect },
  monitor_only: { tokens: 0, tools: 0, correct: monitorCorrect },
}, budget: audit.budget, decision: audit.decision, items: {
  wake: wakeItems, batch: batchItems,
}, sha256: sha(out) }, null, 2));
