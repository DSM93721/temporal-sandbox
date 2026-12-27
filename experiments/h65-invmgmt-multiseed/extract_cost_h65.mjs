import fs from "node:fs";
import path from "node:path";
const root = process.env.USERPROFILE + "\\.dsh\\sessions\\--C-Users-<user>-Documents-deepseek-harness-default-workspace--";
process.argv = process.argv.slice(0, 2);
const { decodeSessionFile } = await import("file:///" + process.cwd().replace(/\\/g, "/") + "/decode-session.mjs");
const out = {};
for (const d of fs.readdirSync(root)) {
  const p = path.join(root, d, "session.v4.jsonl.zstd");
  if (!fs.existsSync(p)) continue;
  if (fs.statSync(p).mtimeMs < Date.parse("2026-12-27T08:28:00+08:00")) continue;
  let lines; try { lines = decodeSessionFile(p).split("\n").filter(l=>l.trim()).map(l=>JSON.parse(l)); } catch { continue; }
  const head = lines.find(o => o.type === "session"); if (!head || head.origin !== "subagent") continue;
  const desc = lines.find(o => o.type === "subagent/descriptor"); const label = desc?.data?.label ?? "?";
  if (!/^Seed(123|456|789) block/.test(label)) continue;
  const asst = lines.filter(o => o.type === "assistant/message");
  const sum = { inputTokens:0, outputTokens:0, cacheReadTokens:0, cacheWriteTokens:0, totalTokens:0 };
  let noUsage = 0;
  for (const a of asst) { if (!a.data.usage) { noUsage++; continue; } for (const k of Object.keys(sum)) sum[k] += a.data.usage[k] ?? 0; }
  const toolEvents = lines.filter(o => /^tool/.test(o.type || "")).length;
  out[label] = { sessionId: d, createdAt: head.createdAt, lastEvent: lines[lines.length-1].time, spanMs: lines[lines.length-1].time - head.createdAt, assistantCount: asst.length, noUsageAssistants: noUsage, usageSum: sum, toolEvents };
}
fs.writeFileSync("research-temporal-sandbox/experiments/h65-invmgmt-multiseed/cost_h65.json", JSON.stringify(out, null, 2));
const bySeed = {};
for (const [label, v] of Object.entries(out)) { const seed = label.match(/^Seed(\d+)/)[1]; bySeed[seed] ??= { tokens:0, spanMs:0, calls:0, missingUsage:0, tools:0 };
  bySeed[seed].tokens += v.usageSum.totalTokens; bySeed[seed].spanMs += v.spanMs; bySeed[seed].calls += 1; bySeed[seed].missingUsage += v.noUsageAssistants; bySeed[seed].tools += v.toolEvents; }
console.log("sessions", Object.keys(out).length);
for (const [seed,v] of Object.entries(bySeed)) console.log("seed", seed, "calls", v.calls, "tokens", v.tokens, "spanMin", (v.spanMs/60000).toFixed(2), "missingUsage", v.missingUsage, "tools", v.tools);
console.log("labels:", Object.keys(out).join(" | "));
