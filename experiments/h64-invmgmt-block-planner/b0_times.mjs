import path from "node:path";
const root = process.env.USERPROFILE + "\\.dsh\\sessions\\--C-Users-<user>-Documents-deepseek-harness-default-workspace--\\<session-id>\\session.v4.jsonl.zstd";
process.argv = process.argv.slice(0, 2);
const { decodeSessionFile } = await import("file:///" + process.cwd().replace(/\\/g, "/") + "/decode-session.mjs");
const lines = decodeSessionFile(root).split("\n").filter(l=>l.trim()).map(l=>JSON.parse(l));
for (const o of lines) if (["user/message","assistant/message","agent/inbox/spliced","turn/start","turn/end"].includes(o.type)) console.log(o.type, new Date(o.time).toISOString(), o.type==="assistant/message" ? JSON.stringify(o.data.usage ?? null) : "");
const um = lines.filter(o => o.type === "user/message");
console.log("user/message texts:", um.map(x => JSON.stringify(x.data?.content ?? x.data).slice(0, 120)));
