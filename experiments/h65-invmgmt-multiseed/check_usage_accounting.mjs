import fs from "node:fs";
process.argv = process.argv.slice(0, 2);
const { decodeSessionFile } = await import("file:///" + process.cwd().replace(/\\/g, "/") + "/decode-session.mjs");
const root = process.env.USERPROFILE + "\\.dsh\\sessions\\--C-Users-<user>-Documents-deepseek-harness-default-workspace--";
const files = {"b0(H64)":"<session-id>","b1(H64)":"<session-id>"};
for (const [name,id] of Object.entries(files)) {
  const lines = decodeSessionFile(root+"\\"+id+"\\session.v4.jsonl.zstd").split("\n").filter(l=>l.trim()).map(l=>JSON.parse(l));
  console.log("====", name);
  for (const o of lines) if (o.type === "assistant/message") {
    const c = o.data.message.content || [];
    console.log("time", new Date(o.time).toISOString(), "hasUsage", !!o.data.usage, "usage", JSON.stringify(o.data.usage||null));
    for (const x of c) console.log("   type=", x.type, "chars=", (x.text||"").length, "head=", JSON.stringify((x.text||"").slice(0,80)));
  }
}
