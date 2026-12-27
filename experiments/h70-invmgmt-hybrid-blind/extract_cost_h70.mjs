import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

// Run from the workspace root only after the H70 coordinator has finished.
// This reads session logs; it makes no model calls and does not touch answers.
const workspace = process.cwd();
const slug = workspace
  .replace(/[^A-Za-z0-9]+/g, "-")
  .replace(/^-+|-+$/g, "");
const sessionRoot = path.join(
  process.env.USERPROFILE,
  ".dsh",
  "sessions",
  "--" + slug + "--",
);
const outPath = path.join(
  workspace,
  "research-temporal-sandbox",
  "experiments",
  "h70-invmgmt-hybrid-blind",
  "cost_h70.json",
);
const coordinatorLabel = "H70 blind coordinator";
const readerLabels = [8301, 8302, 8303, 8304, 8305, 8306].map(
  (seed) => "H70 reader " + seed,
);
const wanted = new Set([coordinatorLabel, ...readerLabels]);

process.argv = process.argv.slice(0, 2);
const { decodeSessionFile } = await import(
  pathToFileURL(path.join(workspace, "decode-session.mjs")).href
);

const emptyUsage = () => ({
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
  totalTokens: 0,
});
const sums = [];
if (fs.existsSync(sessionRoot)) {
  for (const dir of fs.readdirSync(sessionRoot)) {
    const file = path.join(sessionRoot, dir, "session.v4.jsonl.zstd");
    if (!fs.existsSync(file)) continue;
    let lines;
    try {
      lines = decodeSessionFile(file)
        .split("\n")
        .filter((line) => line.trim())
        .map((line) => JSON.parse(line));
    } catch {
      continue;
    }
    const head = lines.find((o) => o.type === "session");
    if (!head || head.origin !== "subagent") continue;
    const descriptor = lines.find((o) => o.type === "subagent/descriptor");
    const label = descriptor?.data?.label ?? "?";
    if (!wanted.has(label)) continue;
    const assistants = lines.filter((o) => o.type === "assistant/message");
    const usage = emptyUsage();
    let noUsage = 0;
    for (const assistant of assistants) {
      if (!assistant.data?.usage) {
        noUsage += 1;
        continue;
      }
      for (const key of Object.keys(usage)) {
        usage[key] += assistant.data.usage[key] ?? 0;
      }
    }
    const last = lines.length ? lines[lines.length - 1].time : null;
    const createdAt = head.createdAt;
    sums.push({
      label,
      role: label === coordinatorLabel ? "coordinator" : "reader",
      seed: label === coordinatorLabel ? null : Number(label.slice(-4)),
      sessionId: dir,
      parentSession: head.parentSession ?? null,
      createdAt,
      lastEvent: last,
      spanMs:
        typeof last === "number" && typeof createdAt === "number"
          ? last - createdAt
          : null,
      assistantCount: assistants.length,
      noUsageAssistants: noUsage,
      usageSum: usage,
      toolNames: lines
        .filter((o) => o.type === "tool/call")
        .map((o) => o.data?.name),
    });
  }
}

sums.sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
const groups = {};
for (const label of [coordinatorLabel, ...readerLabels]) {
  groups[label] = sums.filter((row) => row.label === label);
}
const totals = emptyUsage();
let spanMsSum = 0;
for (const row of sums) {
  for (const key of Object.keys(totals)) totals[key] += row.usageSum[key];
  spanMsSum += row.spanMs ?? 0;
}
const duplicateLabels = Object.entries(groups)
  .filter(([, rows]) => rows.length > 1)
  .map(([label]) => label);
const missingCoordinator = groups[coordinatorLabel].length === 0;
const missingReaderSeeds = readerLabels
  .filter((label) => groups[label].length === 0)
  .map((label) => Number(label.slice(-4)));

const result = {
  experiment: "H70",
  scopeNote:
    "Coordinator and reader subagent session logs only. Root parent rel_metrics is separate. " +
    "Usage sums are cumulative child-session costs, not net savings; spanMs sums overlap.",
  generatedAt: new Date().toISOString(),
  workspace,
  sessionRoot,
  labels: { coordinator: coordinatorLabel, readers: readerLabels },
  groups,
  sessions: sums,
  totals: {
    nSessions: sums.length,
    usageSum: totals,
    spanMsSum,
  },
  gaps: { missingCoordinator, missingReaderSeeds, duplicateLabels },
};
fs.writeFileSync(outPath, JSON.stringify(result, null, 2) + "\n", "utf8");
for (const [label, rows] of Object.entries(groups)) {
  for (const row of rows) {
    console.log(
      label,
      "|",
      row.sessionId.slice(0, 8),
      "tokens",
      row.usageSum.totalTokens,
      "in",
      row.usageSum.inputTokens,
      "cache",
      row.usageSum.cacheReadTokens,
      "out",
      row.usageSum.outputTokens,
      "spanMin",
      (row.spanMs / 60000).toFixed(2),
      "missingUsage",
      row.noUsageAssistants,
      "tools",
      [...new Set(row.toolNames)].join(","),
    );
  }
}
console.log(
  "TOTAL",
  sums.length,
  "sessions, tokens",
  totals.totalTokens,
  "spanMinSum",
  (spanMsSum / 60000).toFixed(2),
  "gaps",
  JSON.stringify(result.gaps),
);
