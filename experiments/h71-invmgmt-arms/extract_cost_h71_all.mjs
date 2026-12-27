import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

// H71 cost extractor. Read-only over session logs; writes cost_h71_all.json.
// Scans EVERY subagent session whose label starts with "H71 " (builder,
// coordinator, all readers, verifier, and anything unclassified under H71 ).
// Root parent tokens are deliberately NOT read here: the parent reports its own
// rel_metrics terminal total; root increment = terminal - START_TOKENS.
// All costs are cumulative tokens, not USD and not net savings.
const workspace = process.cwd();
const sessionRoot = path.join(process.env.USERPROFILE, ".dsh", "sessions", "--" + workspace.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "") + "--");
const outPath = path.join(workspace, "research-temporal-sandbox", "experiments", "h71-invmgmt-arms", "cost_h71_all.json");
const { decodeSessionFile } = await import(pathToFileURL(path.join(workspace, "decode-session.mjs")).href);

const START_TOKENS = 4327967;
const ROOT_INCREMENT_TARGET = 1500000;
const TOTAL_GATE_TOKENS = 6100000;
const ROLE_TARGETS = { builder: 250000, coordinator: 900000, readers: 1000000, verifier: 350000 };
const ROLE_ORDER = ["builder", "coordinator", "readers", "verifier", "unclassified"];
const keys = ["inputTokens", "outputTokens", "cacheReadTokens", "cacheWriteTokens", "totalTokens"];

function roleOf(label) {
  const l = String(label);
  if (/^H71\s+prereg[\s_-]*builder\b/i.test(l) || /^H71\s+builder\b/i.test(l)) return "builder";
  if (/^H71\s+(?:blind\s+)?coordinator\b/i.test(l)) return "coordinator";
  if (/^H71\s+reader\b/i.test(l)) return "readers";
  if (/^H71\s+verifier\b/i.test(l)) return "verifier";
  return "unclassified";
}

const rows = [];
let decodedSessions = 0;
let skippedSessions = 0;
let nonSubagent = 0;
for (const dir of fs.existsSync(sessionRoot) ? fs.readdirSync(sessionRoot) : []) {
  const file = path.join(sessionRoot, dir, "session.v4.jsonl.zstd");
  if (!fs.existsSync(file)) continue;
  let lines;
  try { lines = decodeSessionFile(file).split("\n").filter(Boolean).map(JSON.parse); } catch { skippedSessions++; continue; }
  decodedSessions++;
  const head = lines.find(x => x.type === "session");
  if (!head || head.origin !== "subagent") { nonSubagent++; continue; }
  const label = lines.find(x => x.type === "subagent/descriptor")?.data?.label ?? "?";
  if (!label.startsWith("H71 ")) continue;
  const usage = Object.fromEntries(keys.map(k => [k, 0]));
  const assistants = lines.filter(x => x.type === "assistant/message");
  let missingUsage = 0;
  for (const a of assistants) {
    if (!a.data?.usage) { missingUsage++; continue; }
    for (const k of keys) usage[k] += a.data.usage[k] ?? 0;
  }
  const createdAt = head.createdAt;
  const lastEvent = lines.at(-1)?.time ?? null;
  rows.push({
    label, role: roleOf(label), sessionId: dir, parentSession: head.parentSession ?? null,
    createdAt, lastEvent,
    spanMs: typeof createdAt === "number" && typeof lastEvent === "number" ? lastEvent - createdAt : null,
    assistants: assistants.length, missingUsage, usage,
    tools: [...new Set(lines.filter(x => x.type === "tool/call").map(x => x.data?.name))],
  });
}
rows.sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));

const total = Object.fromEntries(keys.map(k => [k, rows.reduce((s, r) => s + r.usage[k], 0)]));
const totalAssistants = rows.reduce((s, r) => s + r.assistants, 0);
const totalMissingUsage = rows.reduce((s, r) => s + r.missingUsage, 0);
const duplicateLabels = [...new Set(rows.map(r => r.label))].filter(l => rows.filter(r => r.label === l).length > 1);
const duplicateSessionIds = [...new Set(rows.map(r => r.sessionId))].filter(id => rows.filter(r => r.sessionId === id).length > 1);

const roles = {};
for (const role of ROLE_ORDER) {
  const rr = rows.filter(r => r.role === role);
  const usage = Object.fromEntries(keys.map(k => [k, rr.reduce((s, r) => s + r.usage[k], 0)]));
  const entry = {
    nSessions: rr.length,
    ...usage,
    assistants: rr.reduce((s, r) => s + r.assistants, 0),
    missingUsage: rr.reduce((s, r) => s + r.missingUsage, 0),
    duplicateLabels: [...new Set(rr.map(r => r.label))].filter(l => rr.filter(x => x.label === l).length > 1),
    sessionIds: rr.map(r => r.sessionId),
  };
  if (role in ROLE_TARGETS) {
    entry.targetTokens = ROLE_TARGETS[role];
    entry.hasSessions = rr.length > 0;
    entry.overTarget = usage.totalTokens > ROLE_TARGETS[role];
    entry.withinTarget = usage.totalTokens <= ROLE_TARGETS[role];
  }
  roles[role] = entry;
}

const result = {
  experiment: "H71",
  scopeNote: "All H71-labeled subagent sessions (label prefix 'H71 '): prereg builder (implementation + offline tests), coordinator (blind run), every fresh reader, verifier, plus any unclassified H71 label. Not the root parent; root increment is reported separately via rel_metrics. Cumulative tokens only, not USD and not net savings.",
  generatedAt: new Date().toISOString(),
  sessionRoot,
  scan: { decodedSessions, skippedSessions, nonSubagentSessionsIgnored: nonSubagent, h71Sessions: rows.length },
  roleClassification: "builder: /^H71 prereg builder|^H71 builder/; coordinator: /^H71 (blind )?coordinator/; readers: /^H71 reader/; verifier: /^H71 verifier/; everything else under 'H71 ' is unclassified",
  targets: {
    builderTokens: ROLE_TARGETS.builder, coordinatorTokens: ROLE_TARGETS.coordinator,
    readersTokens: ROLE_TARGETS.readers, verifierTokens: ROLE_TARGETS.verifier,
    rootIncrementTokens: ROOT_INCREMENT_TARGET, totalGateTokens: TOTAL_GATE_TOKENS,
    rootStartTokens: START_TOKENS,
  },
  c1Formula: "(root terminal rel_metrics totalTokens - 4327967) + totals.totalTokens <= 6100000; root must be measured separately by the parent after all H71 work; children over target or missing usage must be reported as-is",
  rows,
  roles,
  totals: {
    nSessions: rows.length, ...total, assistants: totalAssistants,
    missingUsage: totalMissingUsage, duplicateLabels, duplicateSessionIds,
    unclassifiedSessions: roles.unclassified.nSessions,
  },
};
fs.writeFileSync(outPath, JSON.stringify(result, null, 2) + "\n", "utf8");
for (const r of rows) {
  console.log(r.role, "|", r.label, "|", r.sessionId.slice(0, 8), "tokens", r.usage.totalTokens, "spanMin", ((r.spanMs ?? 0) / 60000).toFixed(2), "assistants", r.assistants, "missingUsage", r.missingUsage, "tools", r.tools.join(","));
}
for (const role of ROLE_ORDER) {
  const x = roles[role];
  if (x.nSessions > 0 || role in ROLE_TARGETS) console.log("ROLE", role, "sessions", x.nSessions, "tokens", x.totalTokens, "missingUsage", x.missingUsage, "target", x.targetTokens ?? "-", "overTarget", x.overTarget ?? "-");
}
console.log("TOTAL", rows.length, "sessions", total.totalTokens, "missingUsage", totalMissingUsage, "duplicates", JSON.stringify(duplicateLabels));
console.log("C1 requires parent rel_metrics: (root terminal - " + START_TOKENS + ") + " + total.totalTokens + " <= " + TOTAL_GATE_TOKENS);
