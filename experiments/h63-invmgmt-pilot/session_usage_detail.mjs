import { decodeSessionFile } from "../../../decode-session.mjs";
const p = process.argv[2];
const lines = decodeSessionFile(p).split("\n").filter(l => l.trim()).map(l => JSON.parse(l));
for (const o of lines) {
  const t = o.type;
  if (["assistant/message","step/end","turn/end"].includes(t)) {
    const s = JSON.stringify(o);
    console.log("==", t, "bytes", s.length);
    const d = o.data ?? {};
    console.log("dataKeys", Object.keys(d));
    if (t === "assistant/message") {
      const m = d.message ?? {};
      console.log("messageKeys", Object.keys(m));
      for (const k of Object.keys(m)) { const v = m[k]; if (k !== "content") console.log("  ", k, "=", JSON.stringify(v).slice(0, 400)); }
      console.log("  content types:", (m.content||[]).map(c => c.type));
    } else {
      console.log(s.slice(0, 1200));
    }
  }
}
