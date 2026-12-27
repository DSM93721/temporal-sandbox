import fs from "node:fs";
import path from "node:path";
const root = process.env.USERPROFILE + "\\.dsh\\sessions\\--C-Users-<user>-Documents-deepseek-harness-default-workspace--";
process.argv = process.argv.slice(0, 2);
const { decodeSessionFile } = await import("file:///" + process.cwd().replace(/\\/g, "/") + "/decode-session.mjs");
const out = {};
for (const d of fs.readdirSync(root)) {
  const p = path.join(root, d, "session.v4.jsonl.zstd"); if (!fs.existsSync(p)) continue;
  if (fs.statSync(p).mtimeMs < Date.parse("2026-12-27T10:32:00+08:00")) continue;
  let lines; try { lines = decodeSessionFile(p).split("\n").filter(l=>l.trim()).map(l=>JSON.parse(l)); } catch { continue; }
  const head = lines.find(o => o.type === "session"); if (!head || head.origin !== "subagent") continue;
  const desc = lines.find(o => o.type === "subagent/descriptor"); const label = desc?.data?.label ?? "?";
  const asst = lines.filter(o => o.type === "assistant/message");
  const sum = { inputTokens:0, outputTokens:0, cacheReadTokens:0, cacheWriteTokens:0, totalTokens:0 }; let noUsage=0;
  for (const a of asst) { if (!a.data.usage) { noUsage++; continue; } for (const k of Object.keys(sum)) sum[k] += a.data.usage[k] ?? 0; }
  const toolNames = lines.filter(o => o.type === "tool/call").map(o => o.data?.name);
  out[label] = { sessionId: d, parentSession: head.parentSession, createdAt: head.createdAt, lastEvent: lines[lines.length-1].time, spanMs: lines[lines.length-1].time - head.createdAt, assistantCount: asst.length, noUsageAssistants: noUsage, usageSum: sum, toolNames };
}
fs.writeFileSync("research-temporal-sandbox/experiments/h69-invmgmt-wake-blind2/cost_h69.json", JSON.stringify(out, null, 2));
for (const [k,v] of Object.entries(out)) console.log(k, "|", v.sessionId.slice(0,8), "tokens", v.usageSum.totalTokens, "in", v.usageSum.inputTokens, "cache", v.usageSum.cacheReadTokens, "out", v.usageSum.outputTokens, "spanMin", (v.spanMs/60000).toFixed(2), "missing", v.noUsageAssistants, "tools", [...new Set(v.toolNames)].join(','));
let tot=0, span=0; for (const v of Object.values(out)) { tot+=v.usageSum.totalTokens; span+=v.spanMs; }
console.log("TOTAL", Object.keys(out).length, "sessions, tokens", tot, "spanMin", (span/60000).toFixed(2));
