const p = process.argv[2]; process.argv = process.argv.slice(0, 2);
const { decodeSessionFile } = await import("../../../decode-session.mjs");
const lines = decodeSessionFile(p).split("\n").filter(l => l.trim()).map(l => JSON.parse(l));
for (const o of lines) {
  const t = o.type;
  if (["assistant/message","step/end"].includes(t)) {
    const d = o.data ?? {};
    console.log("==", t, "time", o.time, "dataKeys", Object.keys(d));
    if (t === "assistant/message") {
      const m = d.message ?? {};
      console.log("messageKeys", Object.keys(m));
      for (const k of Object.keys(m)) { if (k !== "content") console.log("  ", k, "=", JSON.stringify(m[k]).slice(0, 600)); }
    } else console.log(JSON.stringify(d).slice(0, 1000));
  }
}
