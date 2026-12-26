#!/usr/bin/env node
// PILOT-043: score four independent per-case reports on the same P42 alarm batch.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gradeP30Report } from './p30-score.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const batchDir = join(HERE, 'evidence', 'p30-batch-ad2cd334');
const manifest = JSON.parse(readFileSync(join(batchDir, 'manifest.json'), 'utf8'));
const targets = manifest.cases.filter((c) => c.alarm_present);
const rows = [];
for (const mc of targets) {
  const key = JSON.parse(readFileSync(mc.key_path, 'utf8'));
  const reportPath = join(dirname(mc.bundle_path), 'p43-case-report.json');
  let grade;
  try {
    const text = readFileSync(reportPath, 'utf8');
    grade = gradeP30Report(text, key);
    grade.report_bytes = Buffer.byteLength(text, 'utf8');
  } catch (err) {
    grade = { schema_valid: false, overall_pass: false, diagnosis_correct: false, expected: key.fault_type, error: String(err.message || err) };
  }
  rows.push({ case: mc.case, ...grade });
}
const valid = rows.filter((r) => r.schema_valid && r.evidence_ok && r.within_word_budget).length;
const correct = rows.filter((r) => r.overall_pass).length;
const summary = { total: rows.length, valid_format: valid, correct, q1_quality_match: valid === targets.length && correct === targets.length };
const result = { schema: 'ts.p43-score.v0', batch_id: manifest.batch_id, summary, cases: rows };
writeFileSync(join(batchDir, 'p43-score.json'), JSON.stringify(result, null, 2) + '\n', 'utf8');
console.log(JSON.stringify({ out_path: join(batchDir, 'p43-score.json'), summary }, null, 2));
