#!/usr/bin/env node
// Independent scorer for PILOT-003. It is the only code that reads both the hidden key and child feedback.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { FAULTS } from './sandbox-model.mjs';

const ALLOWED_DIAGNOSES = new Set([...FAULTS, 'inconclusive']);
const REQUIRED_KEYS = ['diagnosis', 'confidence', 'evidence'];
const ALLOWED_KEYS = new Set([...REQUIRED_KEYS, 'notes']);
const WORD_BUDGET = 180;

export function extractJsonObject(text) {
  if (typeof text !== 'string') throw new TypeError('report is not text');
  const first = text.indexOf('{');
  const last = text.lastIndexOf('}');
  if (first < 0 || last <= first) throw new Error('no JSON object found');
  return JSON.parse(text.slice(first, last + 1));
}

export function gradeReport(reportText, key) {
  let parsed = null;
  let parseError = null;
  try { parsed = extractJsonObject(reportText); } catch (err) { parseError = String(err.message || err); }
  const wordCount = reportText.trim().split(/\s+/).filter(Boolean).length;
  const withinWordBudget = wordCount <= WORD_BUDGET;
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      schema_valid: false, parse_error: parseError || 'not an object',
      within_word_budget: withinWordBudget, word_count: wordCount,
      diagnosis_correct: false, evidence_ok: false, overall_pass: false,
      expected: key.fault_type,
    };
  }
  const keys = Object.keys(parsed);
  const hasRequired = REQUIRED_KEYS.every((k) => Object.hasOwn(parsed, k));
  const noExtras = keys.every((k) => ALLOWED_KEYS.has(k));
  const diagnosisAllowed = typeof parsed.diagnosis === 'string' && ALLOWED_DIAGNOSES.has(parsed.diagnosis);
  const confidenceValid = typeof parsed.confidence === 'number' && Number.isFinite(parsed.confidence) &&
    parsed.confidence >= 0 && parsed.confidence <= 1;
  const evidenceArray = Array.isArray(parsed.evidence);
  const evidenceStrings = evidenceArray && parsed.evidence.length >= 2 &&
    parsed.evidence.every((x) => typeof x === 'string' && x.trim().length > 0);
  const numericAnchor = evidenceStrings && parsed.evidence.some((x) => /\d/.test(x));
  const notesValid = parsed.notes === undefined || typeof parsed.notes === 'string';
  const schemaValid = hasRequired && noExtras && diagnosisAllowed && confidenceValid &&
    evidenceStrings && notesValid;
  const evidenceOk = evidenceStrings && numericAnchor;
  const diagnosisCorrect = diagnosisAllowed && parsed.diagnosis === key.fault_type;
  return {
    schema_valid: schemaValid,
    parse_error: parseError,
    required_keys_present: hasRequired,
    no_extra_keys: noExtras,
    diagnosis_allowed: diagnosisAllowed,
    confidence_valid: confidenceValid,
    evidence_ok: evidenceOk,
    within_word_budget: withinWordBudget,
    word_count: wordCount,
    submitted_diagnosis: parsed.diagnosis ?? null,
    submitted_confidence: parsed.confidence ?? null,
    evidence_count: evidenceArray ? parsed.evidence.length : 0,
    numeric_anchor_present: numericAnchor,
    diagnosis_correct: diagnosisCorrect,
    expected: key.fault_type,
    overall_pass: schemaValid && evidenceOk && withinWordBudget && diagnosisCorrect,
  };
}

function main() {
  const args = process.argv.slice(2);
  const val = (flag) => {
    const i = args.indexOf(flag);
    if (i < 0 || i + 1 >= args.length) throw new Error(`missing ${flag}`);
    return args[i + 1];
  };
  const key = JSON.parse(readFileSync(val('--key'), 'utf8'));
  const reportText = readFileSync(val('--report'), 'utf8');
  const score = gradeReport(reportText, key);
  const out = val('--out');
  writeFileSync(out, JSON.stringify(score, null, 2) + '\n', 'utf8');
  console.log(JSON.stringify(score));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
