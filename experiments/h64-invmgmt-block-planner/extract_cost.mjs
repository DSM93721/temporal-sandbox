import fs from "node:fs";
import path from "node:path";
const root = process.env.USERPROFILE + "\\.dsh\\sessions\\--C-Users-<user>-Documents-deepseek-harness-default-workspace--";
const dirs = fs.readdirSync(root).filter(d => d.includes("-")).map(d => ({ d, p: path.join(root, d, "session.v4.jsonl.zstd"), m: fs.existsSync(path.join(root, d, "session.v4.jsonl.zstd")) ? fs.statSync(path.join(root, d, "session.v4.jsonl.zstd")).mtimeMs : 0 })).filter(x => x.m > Date.parse("2026-12-27T00:00:00+08:00"));
process.argv = process.argv.slice(0, 2);
const { decodeSessionFile } = await import("file:///" + process.cwd().replace(/\\/g, "/") + "/decode-session.mjs");
const out = {};
for (const { d, m } of dirs.sort((a,b)=>a.m-b.m)) {
  let lines; try { lines = decodeSessionFile(path.join(root, d, "session.v4.jsonl.zstd")).split("\n").filter(l=>l.trim()).map(l=>JSON.parse(l)); } catch(e) { continue; }
  const head = lines.find(o => o.type === "session"); if (!head || head.origin !== "subagent") continue;
  const desc = lines.find(o => o.type === "subagent/descriptor");
  const label = desc?.data?.label ?? "?";
  const assistants = lines.filter(o => o.type === "assistant/message").map(o => ({ time: o.time, usage: o.data.usage, text: (o.data.message.content||[]).filter(c=>c.type==="text").map(c=>c.text).join("") }));
  const toolEvents = lines.filter(o => o.type && /tool/i.test(o.type)).map(o => o.type);
  const sum = { inputTokens:0, outputTokens:0, cacheReadTokens:0, cacheWriteTokens:0, totalTokens:0 };
  for (const a of assistants) for (const k of Object.keys(sum)) sum[k] += a.usage?.[k] ?? 0;
  out[label] = { sessionId: d, createdAt: head.createdAt, lastEvent: lines[lines.length-1].time, spanMs: lines[lines.length-1].time - head.createdAt, assistantCount: assistants.length, usageSum: sum, perAssistant: assistants.map(a => ({ time: a.time, usage: a.usage, text: a.text.slice(0,160) })), toolEventTypes: [...new Set(toolEvents)], nLines: lines.length };
}
fs.writeFileSync("research-temporal-sandbox/experiments/h64-invmgmt-block-planner/cost-evidence.json", JSON.stringify(out, null, 2));
for (const [label,v] of Object.entries(out)) console.log(JSON.stringify({label, sessionId: v.sessionId, createdAt: new Date(v.createdAt).toISOString(), lastEvent: new Date(v.lastEvent).toISOString(), spanMs: v.spanMs, assistantCount: v.assistantCount, usageSum: v.usageSum, toolEvents: v.toolEventTypes}));
