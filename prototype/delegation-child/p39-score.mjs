#!/usr/bin/env node
// PILOT-039 scorer: wake-only reports against post-hoc hidden keys.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gradeP30Report } from './p30-score.mjs';

export function scoreP39(manifestPath) {
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const cases = [];
  for (const c of manifest.cases) {
    const key = JSON.parse(readFileSync(c.key_path, 'utf8'));
    const reportPath = join(dirname(c.wake_path), 'wake-only-report.json');
    let grade;
    try {
      const text = readFileSync(reportPath, 'utf8');
      grade = gradeP30Report(text, key);
      grade.report_bytes = Buffer.byteLength(text, 'utf8');
    } catch (err) {
      grade = { schema_valid: false, overall_pass: false, diagnosis_correct: false, expected: key.fault_type, error: String(err.message || err) };
    }
    cases.push({ case: c.case, wake_bytes: c.wake_bytes, submitted_diagnosis: grade.submitted_diagnosis ?? null, ...grade });
  }
  const correct = cases.filter((c) => c.diagnosis_correct && c.schema_valid && c.evidence_ok && c.within_word_budget).length;
  const formatOk = cases.filter((c) => c.schema_valid && c.evidence_ok && c.within_word_budget).length;
  const inconclusive = cases.filter((c) => c.submitted_diagnosis === 'inconclusive').length;
  const summary = {
    total: cases.length, report_present: cases.filter((c) => c.submitted_diagnosis !== undefined).length,
    format_ok: formatOk, correct_with_valid_report: correct, inconclusive,
    wake_only_basically_sufficient: correct >= 5,
    note: 'n=6 mechanical sufficiency smoke; not a population accuracy/calibration estimate',
  };
  return { schema: 'ts.p39-score.v0', batch_id: manifest.batch_id, summary, cases };
}

function main() {
  const i = process.argv.indexOf('--manifest');
  if (i < 0 || i + 1 >= process.argv.length) throw new Error('missing --manifest');
  const manifestPath = process.argv[i + 1];
  const result = scoreP39(manifestPath);
  const outPath = join(dirname(manifestPath), 'p39-score.json');
  writeFileSync(outPath, JSON.stringify(result, null, 2) + '\n', 'utf8');
  console.log(JSON.stringify({ out_path: outPath, summary: result.summary }, null, 2));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
