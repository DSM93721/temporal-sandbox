#!/usr/bin/env node
// PILOT-042: score one cautious batch report over the alarm subset of a fresh P30-style batch.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gradeP30Report } from './p30-score.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const batchDir = join(HERE, 'evidence', 'p30-batch-ad2cd334');
const manifest = JSON.parse(readFileSync(join(batchDir, 'manifest.json'), 'utf8'));
const report = JSON.parse(readFileSync(join(batchDir, 'p42-batch-report.json'), 'utf8'));
const targets = manifest.cases.filter((c) => c.alarm_present);
const answers = Array.isArray(report.answers) ? report.answers : [];
const rows = [];
for (const mc of targets) {
  const key = JSON.parse(readFileSync(mc.key_path, 'utf8'));
  const ans = answers.find((a) => a.case === mc.case);
  const { case: _caseLabel, ...payload } = ans ?? {};
  const grade = ans ? gradeP30Report(JSON.stringify(payload), key) : { schema_valid: false, overall_pass: false, diagnosis_correct: false, expected: key.fault_type };
  rows.push({ case: mc.case, diagnosis: ans?.diagnosis ?? null, ...grade });
}
const valid = rows.filter((r) => r.schema_valid && r.evidence_ok && r.within_word_budget).length;
const correct = rows.filter((r) => r.overall_pass).length;
const summary = { total: rows.length, valid_format: valid, correct, q1_quality_match: valid === targets.length && correct === targets.length };
const result = { schema: 'ts.p42-score.v0', batch_id: manifest.batch_id, summary, cases: rows };
writeFileSync(join(batchDir, 'p42-score.json'), JSON.stringify(result, null, 2) + '\n', 'utf8');
console.log(JSON.stringify({ out_path: join(batchDir, 'p42-score.json'), summary }, null, 2));
