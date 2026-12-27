import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

// All H70-labeled subagent roles, including pre-run builder and independent verifier.
// Read-only over session logs; root parent rel_metrics is deliberately separate.
const workspace = process.cwd();
const sessionRoot = path.join(process.env.USERPROFILE, ".dsh", "sessions", "--" + workspace.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "") + "--");
const outPath = path.join(workspace, "research-temporal-sandbox", "experiments", "h70-invmgmt-hybrid-blind", "cost_h70_all.json");
const { decodeSessionFile } = await import(pathToFileURL(path.join(workspace, "decode-session.mjs")).href);
const keys = ["inputTokens", "outputTokens", "cacheReadTokens", "cacheWriteTokens", "totalTokens"];
const rows = [];
for (const dir of fs.existsSync(sessionRoot) ? fs.readdirSync(sessionRoot) : []) {
  const file = path.join(sessionRoot, dir, "session.v4.jsonl.zstd");
  if (!fs.existsSync(file)) continue;
  let lines;
  try { lines = decodeSessionFile(file).split("\n").filter(Boolean).map(JSON.parse); } catch { continue; }
  const head = lines.find(x => x.type === "session");
  if (!head || head.origin !== "subagent") continue;
  const label = lines.find(x => x.type === "subagent/descriptor")?.data?.label ?? "?";
  if (!label.startsWith("H70 ")) continue;
  const usage = Object.fromEntries(keys.map(k => [k, 0]));
  const assistants = lines.filter(x => x.type === "assistant/message");
  let missingUsage = 0;
  for (const a of assistants) {
    if (!a.data?.usage) { missingUsage++; continue; }
    for (const k of keys) usage[k] += a.data.usage[k] ?? 0;
  }
  const createdAt = head.createdAt;
  const lastEvent = lines.at(-1)?.time ?? null;
  rows.push({ label, sessionId: dir, parentSession: head.parentSession ?? null, createdAt, lastEvent,
    spanMs: typeof createdAt === "number" && typeof lastEvent === "number" ? lastEvent - createdAt : null,
    assistants: assistants.length, missingUsage, usage,
    tools: [...new Set(lines.filter(x => x.type === "tool/call").map(x => x.data?.name))] });
}
rows.sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
const total = Object.fromEntries(keys.map(k => [k, rows.reduce((s, r) => s + r.usage[k], 0)]));
const duplicates = [...new Set(rows.map(r => r.label))].filter(l => rows.filter(r => r.label === l).length > 1);
const result = { experiment: "H70", scopeNote: "All H70-labeled subagent sessions; includes builder + verifier. Not root parent and not net savings.", generatedAt: new Date().toISOString(), rows, totals: { nSessions: rows.length, ...total }, duplicates };
fs.writeFileSync(outPath, JSON.stringify(result, null, 2) + "\n", "utf8");
for (const r of rows) console.log(r.label, "|", r.sessionId.slice(0, 8), "tokens", r.usage.totalTokens, "spanMin", ((r.spanMs ?? 0) / 60000).toFixed(2), "assistants", r.assistants, "missingUsage", r.missingUsage, "tools", r.tools.join(","));
console.log("TOTAL", rows.length, "sessions", total.totalTokens, "duplicates", JSON.stringify(duplicates));
