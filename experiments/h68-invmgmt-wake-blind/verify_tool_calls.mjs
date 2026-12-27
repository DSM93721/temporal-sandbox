import fs from "node:fs";
const root = process.env.USERPROFILE + "\\.dsh\\sessions\\--C-Users-<user>-Documents-deepseek-harness-default-workspace--";
process.argv = process.argv.slice(0, 2);
const { decodeSessionFile } = await import("file:///" + process.cwd().replace(/\\/g, "/") + "/decode-session.mjs");
const cost = JSON.parse(fs.readFileSync("research-temporal-sandbox/experiments/h68-invmgmt-wake-blind/cost_h68.json","utf8"));
const out = {};
for (const [label, v] of Object.entries(cost)) {
  const lines = decodeSessionFile(root + "\\" + v.sessionId + "\\session.v4.jsonl.zstd").split("\n").filter(l=>l.trim()).map(JSON.parse);
  const calls = lines.filter(o => o.type === "tool/call").map(o => ({ name: o.data?.name, arguments: String(o.data?.arguments||"").slice(0,260) }));
  out[label] = calls;
  console.log(label, JSON.stringify(calls));
}
fs.writeFileSync("research-temporal-sandbox/experiments/h68-invmgmt-wake-blind/tool-calls_h68.json", JSON.stringify(out, null, 2));
