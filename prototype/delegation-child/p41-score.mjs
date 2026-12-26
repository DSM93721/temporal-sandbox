#!/usr/bin/env node
// PILOT-041: score one batch baseline report over the four P30 alarm cases.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gradeP30Report } from './p30-score.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const batchDir = join(HERE, 'evidence', 'p30-batch-e66804f1');
const manifest = JSON.parse(readFileSync(join(batchDir, 'manifest.json'), 'utf8'));
const report = JSON.parse(readFileSync(join(batchDir, 'p41-batch-report.json'), 'utf8'));
const targetCases = ['case-01', 'case-03', 'case-05', 'case-06'];
const answers = Array.isArray(report.answers) ? report.answers : [];
const rows = [];
for (const cname of targetCases) {
  const mc = manifest.cases.find((c) => c.case === cname);
  const key = JSON.parse(readFileSync(mc.key_path, 'utf8'));
  const ans = answers.find((a) => a.case === cname);
  const { case: _caseLabel, ...payload } = ans ?? {};
  const grade = ans ? gradeP30Report(JSON.stringify(payload), key) : { schema_valid: false, overall_pass: false, diagnosis_correct: false, expected: key.fault_type };
  rows.push({ case: cname, diagnosis: ans?.diagnosis ?? null, ...grade });
}
const valid = rows.filter((r) => r.schema_valid && r.evidence_ok && r.within_word_budget).length;
const correct = rows.filter((r) => r.overall_pass).length;
const summary = { total: rows.length, valid_format: valid, correct, q1_pass: valid === 4 && correct >= 3 };
const result = { schema: 'ts.p41-score.v0', batch_id: manifest.batch_id, summary, cases: rows };
writeFileSync(join(batchDir, 'p41-score.json'), JSON.stringify(result, null, 2) + '\n', 'utf8');
console.log(JSON.stringify({ out_path: join(batchDir, 'p41-score.json'), summary }, null, 2));
