#!/usr/bin/env node
// Read-only audit of DSH session logs (zstd JSONL) for token/tool/wall-clock accounting.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { zstdDecompressSync } from 'node:zlib';
import { join } from 'node:path';
import { homedir } from 'node:os';

const WORKSPACE_KEY = '--' + process.cwd().replace(/^([A-Za-z]):[\\/]/, '$1-').replace(/[\\/]/g, '-') + '--';
const ROOT = process.argv[2] || join(homedir(), '.dsh', 'sessions', WORKSPACE_KEY);
const LIMIT = Number(process.argv[3] || 12);
const FILTER = process.argv[4] || '';
const rows = [];
for (const dir of readdirSync(ROOT)) {
  const f = join(ROOT, dir, 'session.v4.jsonl.zstd');
  if (!existsSync(f)) continue;
  try {
    const ls = zstdDecompressSync(readFileSync(f)).toString('utf8').split(/\n/).filter(Boolean).map(JSON.parse);
    const head = ls[0];
    let tokens = 0, billedInput = 0, output = 0, cache = 0, calls = 0, tools = 0;
    let first = Infinity, last = -Infinity, firstUser = '', lastText = '';
    for (const j of ls) {
      if (typeof j.time === 'number') { first = Math.min(first, j.time); last = Math.max(last, j.time); }
      if (j.type === 'assistant/message') {
        const u = j.data?.usage;
        if (u) {
          tokens += u.totalTokens || 0; output += u.outputTokens || 0;
          billedInput += (u.inputTokens || 0) + (u.cacheReadTokens || 0) + (u.cacheWriteTokens || 0);
          cache += (u.cacheReadTokens || 0) + (u.cacheWriteTokens || 0); calls++;
        }
        for (const part of j.data?.message?.content || []) if (part.type === 'text') lastText = part.text;
      }
      if (j.type === 'tool/call') tools++;
      if (j.type === 'user/message' && !firstUser) firstUser = JSON.stringify(j.data || {}).slice(0, 500);
    }
    if (FILTER && !firstUser.includes(FILTER)) continue;
    rows.push({ dir, depth: head.delegationDepth, createdAt: head.createdAt, msgs: calls, tokens,
      billedInput, output, cache, tools, wallMs: last - first, firstUser: firstUser.slice(0, 300), lastText: lastText.slice(0, 400) });
  } catch (e) { /* ignore truncated/non-session */ }
}
rows.sort((a, b) => b.createdAt - a.createdAt);
console.log(JSON.stringify(rows.slice(0, LIMIT), null, 2));
