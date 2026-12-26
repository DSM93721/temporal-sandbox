#!/usr/bin/env node
// PILOT-030 scorer: positive faults must be diagnosed; ambiguous alarms must abstain; quiet cases must never wake.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { FAULTS } from './sandbox-model.mjs';
import { extractJsonObject } from './score.mjs';

const ALLOWED_DIAGNOSES = new Set([...FAULTS, 'inconclusive']);
const REQUIRED_KEYS = ['diagnosis', 'confidence', 'evidence'];
const ALLOWED_KEYS = new Set([...REQUIRED_KEYS, 'notes']);
const WORD_BUDGET = 180;

export function gradeP30Report(reportText, key) {
  let parsed = null, parseError = null;
  try { parsed = extractJsonObject(reportText); } catch (err) { parseError = String(err.message || err); }
  const wordCount = reportText.trim().split(/\s+/).filter(Boolean).length;
  const expected = key.expected_diagnosis ?? key.fault_type;
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { schema_valid: false, parse_error: parseError || 'not an object', within_word_budget: wordCount <= WORD_BUDGET,
      word_count: wordCount, expected, diagnosis_correct: false, evidence_ok: false, overall_pass: false };
  }
  const keys = Object.keys(parsed);
  const hasRequired = REQUIRED_KEYS.every((k) => Object.hasOwn(parsed, k));
  const noExtras = keys.every((k) => ALLOWED_KEYS.has(k));
  const diagnosisAllowed = typeof parsed.diagnosis === 'string' && ALLOWED_DIAGNOSES.has(parsed.diagnosis);
  const confidenceValid = typeof parsed.confidence === 'number' && Number.isFinite(parsed.confidence) && parsed.confidence >= 0 && parsed.confidence <= 1;
  const evidenceArray = Array.isArray(parsed.evidence);
  const evidenceStrings = evidenceArray && parsed.evidence.length >= 2 && parsed.evidence.every((x) => typeof x === 'string' && x.trim().length > 0);
  const numericAnchorCount = evidenceStrings ? parsed.evidence.filter((x) => /\d/.test(x)).length : 0;
  const numericAnchor = evidenceStrings && numericAnchorCount >= 2;
  const notesValid = parsed.notes === undefined || typeof parsed.notes === 'string';
  const schemaValid = hasRequired && noExtras && diagnosisAllowed && confidenceValid && evidenceStrings && notesValid;
  const evidenceOk = evidenceStrings && numericAnchor;
  const diagnosisCorrect = diagnosisAllowed && parsed.diagnosis === expected;
  return {
    schema_valid: schemaValid, parse_error: parseError, required_keys_present: hasRequired,
    no_extra_keys: noExtras, diagnosis_allowed: diagnosisAllowed, confidence_valid: confidenceValid,
    evidence_ok: evidenceOk, within_word_budget: wordCount <= WORD_BUDGET, word_count: wordCount,
    submitted_diagnosis: parsed.diagnosis ?? null, submitted_confidence: parsed.confidence ?? null,
    evidence_count: evidenceArray ? parsed.evidence.length : 0, numeric_anchor_count: numericAnchorCount,
    numeric_anchor_present: numericAnchor,
    diagnosis_correct: diagnosisCorrect, expected,
    overall_pass: schemaValid && evidenceOk && wordCount <= WORD_BUDGET && diagnosisCorrect,
  };
}

export function scoreBatch(manifestPath) {
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const batchDir = dirname(manifestPath);
  const cases = [];
  for (const c of manifest.cases) {
    const key = JSON.parse(readFileSync(c.key_path, 'utf8'));
    const reportPath = join(dirname(c.bundle_path ?? c.sentinel_log_path ?? c.key_path), 'child-report.json');
    if (!c.alarm_present) {
      const falseWake = existsSync(reportPath);
      cases.push({ case: c.case, alarm_present: false, expected: 'no_wake', false_wake: falseWake,
        correct: !falseWake, report_present: falseWake });
      continue;
    }
    if (!existsSync(reportPath)) {
      cases.push({ case: c.case, alarm_present: true, expected: key.expected_diagnosis ?? key.fault_type,
        report_present: false, correct: false, overall_pass: false, diagnosis_correct: false });
      continue;
    }
    const reportText = readFileSync(reportPath, 'utf8');
    const grade = gradeP30Report(reportText, key);
    const ambiguous = key.expected_diagnosis === 'inconclusive';
    cases.push({ case: c.case, alarm_present: true, ambiguous_alarm: ambiguous,
      report_bytes: Buffer.byteLength(reportText, 'utf8'), ...grade });
  }
  const positives = cases.filter((c) => c.alarm_present && !c.ambiguous_alarm);
  const ambiguous = cases.filter((c) => c.alarm_present && c.ambiguous_alarm);
  const quiet = cases.filter((c) => !c.alarm_present);
  const summary = {
    total_cases: cases.length,
    positive_total: positives.length, positive_correct: positives.filter((c) => c.overall_pass).length,
    ambiguous_total: ambiguous.length, ambiguous_correct_abstentions: ambiguous.filter((c) => c.overall_pass).length,
    quiet_total: quiet.length, false_wakes: quiet.filter((c) => c.false_wake).length,
    overall_pass: positives.every((c) => c.overall_pass) && ambiguous.every((c) => c.overall_pass) && quiet.every((c) => c.correct),
    note: 'small smoke count only; no accuracy/calibration claim',
  };
  return { schema: 'ts.p30-score.v0', batch_id: manifest.batch_id, summary, cases };
}

function main() {
  const i = process.argv.indexOf('--manifest');
  if (i < 0 || i + 1 >= process.argv.length) throw new Error('missing --manifest');
  const manifestPath = process.argv[i + 1];
  const result = scoreBatch(manifestPath);
  const outPath = join(dirname(manifestPath), 'p30-score.json');
  writeFileSync(outPath, JSON.stringify(result, null, 2) + '\n', 'utf8');
  console.log(JSON.stringify({ out_path: outPath, summary: result.summary }, null, 2));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
