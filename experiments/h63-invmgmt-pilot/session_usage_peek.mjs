import { decodeSessionFile } from "../../../decode-session.mjs";
const p = process.argv[2];
const lines = decodeSessionFile(p).split("\n").filter(l => l.trim());
const hist = {};
let usageish = [];
for (const l of lines) {
  let o; try { o = JSON.parse(l); } catch { continue; }
  const k = o.type ?? "?"; hist[k] = (hist[k] ?? 0) + 1;
  const s = JSON.stringify(o);
  if (/usage|totalTokens|inputTokens|outputTokens|cacheRead/i.test(s)) usageish.push(s.slice(0, 1200));
}
console.log("hist", JSON.stringify(hist));
console.log("usageish count", usageish.length);
for (const u of usageish.slice(-4)) console.log(u.slice(0, 900));
const last = JSON.parse(lines[lines.length-1]);
console.log("lastType", last.type, "lastKeys", Object.keys(last), "lastData", JSON.stringify(last.data ?? last).slice(0, 500));
