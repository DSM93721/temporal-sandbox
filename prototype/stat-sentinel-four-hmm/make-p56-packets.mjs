#!/usr/bin/env node
// P56 helper: prepare bounded, label-free wake packets and a full-stream batch context.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const OUT = join(HERE, 'evidence', 'p56-budget');
mkdirSync(OUT, { recursive: true });
const txt = readFileSync(join(ROOT, 'data', 'nab_twitter', 'Twitter_volume_PFE.csv'), 'utf8');
const re = /(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}),(\d+)/g;
const rows = []; let m;
while ((m = re.exec(txt))) rows.push({ ts: m[1], v: Number(m[2]) });
const bins = [];
for (let i = 0; i + 5 < rows.length; i += 6) {
  const ms = Date.parse(rows[i].ts.replace(' ', 'T') + 'Z') + 900000;
  bins.push({ mid: new Date(ms).toISOString(), value: rows.slice(i, i + 6).reduce((a, b) => a + b.v, 0) });
}
const cut = Math.floor(bins.length / 2);
const test = bins.slice(cut);
const evidence = JSON.parse(readFileSync(join(HERE, 'evidence', 'p55-pfe-online-evidence.json'), 'utf8'));
const alerts = evidence.series[0].alerts.slice().sort((a, b) => a.midMs - b.midMs);
const packets = alerts.map((a, k) => {
  const idx = bins.findIndex((b) => b.mid === a.mid) - cut;
  return {
    alert_id: `PFE-ALERT-${k + 1}`, stream: 'PFE-test', alert_rule: 'NB p<3e-5',
    window: { mid: a.mid, count: a.value, predicted_mean: Number(a.mu.toFixed(4)),
      z: Number(a.z.toFixed(3)), tail_p: a.p, side: a.side },
    previous_12_counts: test.slice(Math.max(0, idx - 12), idx).map((x) => x.value),
    note: 'Online alert packet at this time; no future counts or ground-truth labels.'
  };
});
for (const p of packets) writeFileSync(join(OUT, `${p.alert_id}.json`), JSON.stringify(p, null, 2) + '\n', 'utf8');
const full = {
  stream: 'PFE-test', test_start: test[0].mid, test_end: test.at(-1).mid,
  note: 'Retrospective always-on batch-review context; counts only, no alert flags or labels.',
  windows: test.map((x, i) => [i, x.mid, x.value])
};
writeFileSync(join(OUT, 'full-stream.json'), JSON.stringify(full), 'utf8');
console.log(JSON.stringify({ cut, testWindows: test.length, alertCount: packets.length,
  packets: packets.map((p) => ({ id: p.alert_id, mid: p.window.mid, count: p.window.count,
    previous_12_counts: p.previous_12_counts })), fullStreamBytes: JSON.stringify(full).length }, null, 2));
