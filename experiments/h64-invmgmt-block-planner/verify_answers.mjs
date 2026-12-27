import fs from "node:fs";
const root = process.env.USERPROFILE + "\\.dsh\\sessions\\--C-Users-<user>-Documents-deepseek-harness-default-workspace--";
const cost = JSON.parse(fs.readFileSync("research-temporal-sandbox/experiments/h64-invmgmt-block-planner/cost-evidence.json","utf8"));
process.argv = process.argv.slice(0, 2);
const { decodeSessionFile } = await import("file:///" + process.cwd().replace(/\\/g, "/") + "/decode-session.mjs");
const out = {};
for (const [label, v] of Object.entries(cost)) {
  const b = Number(label.match(/t=(\d+)/)[1]) / 5;
  const lines = decodeSessionFile(root + "\\" + v.sessionId + "\\session.v4.jsonl.zstd").split("\n").filter(l=>l.trim()).map(l=>JSON.parse(l));
  const texts = lines.filter(o => o.type === "assistant/message").map(o => (o.data.message.content||[]).filter(c=>c.type==="text").map(c=>c.text).join("")).filter(t=>t.trim().length>0);
  const last = texts[texts.length-1].trim();
  const saved = fs.readFileSync("research-temporal-sandbox/experiments/h64-invmgmt-block-planner/answers/block" + String(b).padStart(2,"0") + ".txt","utf8").trim();
  let same = false; try { same = JSON.stringify(JSON.parse(last)) === JSON.stringify(JSON.parse(saved)); } catch {}
  const toolTypes = lines.filter(o => /^tool/.test(o.type || "")).length;
  out["block"+b] = { sessionId: v.sessionId, finalTextChars: last.length, sameJsonAsSaved: same, toolEventCount: toolTypes };
}
fs.writeFileSync("research-temporal-sandbox/experiments/h64-invmgmt-block-planner/answer-log-match.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 1));
