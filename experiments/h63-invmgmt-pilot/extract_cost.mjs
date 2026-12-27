import fs from "node:fs";
const out = {};
const root = process.env.USERPROFILE + "\\.dsh\\sessions\\--C-Users-<user>-Documents-deepseek-harness-default-workspace--";
const ids = { L1: "<session-id>", L0: "<session-id>" };
process.argv = process.argv.slice(0, 2);
const { decodeSessionFile } = await import("file:///" + process.cwd().replace(/\\/g,"/") + "/decode-session.mjs");
for (const [arm, id] of Object.entries(ids)) {
  const p = root + "\\" + id + "\\session.v4.jsonl.zstd";
  const lines = decodeSessionFile(p).split("\n").filter(l => l.trim()).map(l => JSON.parse(l));
  const head = lines.find(o => o.type === "session");
  const assistant = lines.filter(o => o.type === "assistant/message");
  const last = lines[lines.length - 1];
  out[arm] = { sessionId: id, createdAt: head.createdAt, lastEventTime: last.time, wallMs: last.time - head.createdAt,
    assistant: assistant.map(a => ({ time: a.time, usage: a.data.usage, contentTypes: a.data.message.content.map(c => c.type), text: a.data.message.content.filter(c => c.type === "text").map(c => c.text).join("") })),
    types: lines.reduce((m,o)=>{m[o.type]=(m[o.type]||0)+1;return m;}, {}) };
}
fs.writeFileSync("research-temporal-sandbox/experiments/h63-invmgmt-pilot/cost-evidence.json", JSON.stringify(out, null, 2));
for (const [arm,v] of Object.entries(out)) {
  console.log("==", arm, v.sessionId, "createdAt", new Date(v.createdAt).toISOString(), "last", new Date(v.lastEventTime).toISOString(), "wallMs", v.wallMs);
  for (const a of v.assistant) console.log("assistant time", new Date(a.time).toISOString(), "usage", JSON.stringify(a.usage), "types", a.contentTypes.join(","));
  console.log("text:", JSON.stringify(v.assistant.map(a=>a.text).join("")));
}
