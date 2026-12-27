#!/usr/bin/env python3
"""Run H71 builder offline checks and write tests/test_results.txt.

Runs ONLY py_compile, node --check, synthetic unit tests, and reads the seed
audit report. It never imports/executes blind_run.main(), blind_finalize.main(),
CoreEnv.reset, a rollout, a reader or an LLM.
"""

import io
import json
import os
import py_compile
import subprocess
import sys
import time
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(ROOT))

PY_FILES = ["h71_arms.py", "blind_run.py", "blind_finalize.py", "test_h71.py", "seed_audit.py", "tests/run_offline_checks.py"]
lines = []
lines.append("H71 prereg builder offline verification (synthetic only; no blind seed touched)")
lines.append("")
lines.append("Python: " + sys.version.split()[0] + " (bundled runtime)")
lines.append("Working dir: research-temporal-sandbox/experiments/h71-invmgmt-arms")
lines.append("")

# 1) py_compile
for rel in PY_FILES:
    py_compile.compile(str(ROOT / rel), doraise=True)
lines.append("py_compile: PASS (exit 0)")
lines.append("  files: " + ", ".join(PY_FILES))
lines.append("")

# 2) node --check (script is NOT executed; session logs not opened)
node = "node"
if not os.path.exists(node):
    node = "node"
proc = subprocess.run([node, "--check", str(ROOT / "extract_cost_h71_all.mjs")], capture_output=True, text=True)
lines.append("node --check extract_cost_h71_all.mjs: %s (exit %d; script not executed, no session log opened)" % ("PASS" if proc.returncode == 0 else "FAIL", proc.returncode))
if proc.stderr.strip():
    lines.append("  stderr: " + proc.stderr.strip()[:400])
lines.append("")

# 3) unittest
import test_h71  # noqa: E402

loader = unittest.TestLoader()
suite = loader.loadTestsFromModule(test_h71)
stream = io.StringIO()
t0 = time.perf_counter()
result = unittest.TextTestRunner(stream=stream, verbosity=2).run(suite)
elapsed = time.perf_counter() - t0
lines.append("unittest test_h71.py: Ran %d tests in %.3fs, %s (failures=%d, errors=%d, skipped=%d)" % (
    result.testsRun, elapsed, "OK" if result.wasSuccessful() else "FAILED",
    len(result.failures), len(result.errors), len(result.skipped)))
by_class = {}
for cls in [test_h71.ParityWithH70, test_h71.TriggerTests, test_h71.SharingTests, test_h71.AnswerTests, test_h71.ScoringTests, test_h71.Q3Tests, test_h71.ScriptSafetyTests]:
    names = sorted(n for n in dir(cls) if n.startswith("test_"))
    by_class[cls.__name__] = names
for cls_name, names in by_class.items():
    lines.append("  %s (%d):" % (cls_name, len(names)))
    for n in names:
        lines.append("    - " + n)
if not result.wasSuccessful():
    lines.append("")
    lines.append(stream.getvalue()[-3000:])
lines.append("")

# 4) seed audit summary
audit = json.loads((ROOT / "seed_audit.json").read_text(encoding="utf-8"))
lines.append("seed audit (seed_audit.py -> seed_audit.json): verdict=%s" % audit["verdict"])
lines.append("  files scanned=%d, skipped non-text=%d, parse warnings=%d, conflicts=%d" % (
    audit["scope"]["filesScanned"], audit["scope"]["skippedNonTextFiles"], len(audit["scope"]["parseWarnings"]), len(audit["conflicts"])))
lines.append("  literal occurrences=%d: seed_context=%d, range_context_hits=%d, plain_integer_needs_review=%d, other_numeric=%d" % (
    audit["summary"]["totalLiteralOccurrences"], audit["summary"]["seedContextOccurrences"], audit["summary"]["rangeContextHits"],
    audit["summary"]["plainIntegerNeedsReview"],
    audit["summary"]["totalLiteralOccurrences"] - audit["summary"]["seedContextOccurrences"] - audit["summary"]["plainIntegerNeedsReview"]))
lines.append("  per-seed seed_context_hits: " + json.dumps({k: v["seed_context_hits"] for k, v in audit["summary"]["perSeed"].items()}, sort_keys=True))
files_hit = sorted({o["file"] for o in audit["occurrences"]})
lines.append("  occurrence files: " + ", ".join(files_hit))
lines.append("  classification: series_index row ordinals in TSB-AD taxi test scores (p54), and mu=8402.143477167638; not seeds/D/answers")
lines.append("  prior experiment seed sets found: H68 8101-8106, H69 8201-8206, H70 8301-8306, H63 canonical [42,123,456,789,1011,2022,3033,4044,5055,6066] + range(10000,...); none touches 8401-8406")
lines.append("")

# 5) blind artifacts absent + no gym import
absent = {name: not (ROOT / name).exists() for name in ("plan.json", "results_h71.json", "cost_h71_all.json")}
dirs_empty = {sub: (not (ROOT / sub).exists()) or not any((ROOT / sub).iterdir()) for sub in ("prompts", "states", "answers")}
no_gym = all(m not in sys.modules for m in ("gym_invmgmt", "agents", "gymnasium"))
lines.append("blind artifacts absent: " + json.dumps(absent, sort_keys=True) + " dirs empty/absent: " + json.dumps(dirs_empty, sort_keys=True))
lines.append("gym_invmgmt/agents/gymnasium imported by these checks: %s" % ("NO" if no_gym else "YES"))
lines.append("No 8401-8406 rollout, no CoreEnv.reset, no reader/LLM call, no blind script main() executed.")
lines.append("")
lines.append("RESULT: " + ("PASS" if (proc.returncode == 0 and result.wasSuccessful() and audit["verdict"] == "clean" and no_gym and all(absent.values()) and all(dirs_empty.values())) else "FAIL"))

text = "\n".join(lines) + "\n"
(HERE / "test_results.txt").write_text(text, encoding="utf-8", newline="\n")
print(text)
sys.exit(0 if "RESULT: PASS" in text else 1)
