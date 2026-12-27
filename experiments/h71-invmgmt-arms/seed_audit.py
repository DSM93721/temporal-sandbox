#!/usr/bin/env python3
"""H71 seed-reservation audit (offline, read-only over prior experiments).

Scans every prior file under research-temporal-sandbox/experiments/ (this H71
directory excluded) for the reserved blind seeds 8401-8406.

Evidence classes:
  seed_context  - the integer appears in a structured seed declaration or
                  identifier: SEEDS/seed list (Python AST, JSON fields, JS/text
                  list blocks), seed= keyword/call argument, for-seed loop,
                  per-seed result key, seed<k> file/prompt/state name, or a
                  seed-context range covering it.
  numeric_other - the digits appear only as an unrelated numeric value (profit,
                  float, hash/uuid-like token, plain integer) with no seed role.

verdict is "clean" only when zero seed_context hits exist for all six targets
and no seed-context range covers them. This script imports no gym code and runs
no rollout, reader, or LLM call.
"""

from __future__ import annotations

import ast
import json
import re
import sys
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
SELF_NAME = HERE.name
TARGETS = [8401, 8402, 8403, 8404, 8405, 8406]
TARGET_SET = set(TARGETS)
TARGET_STR = {str(t) for t in TARGETS}
TEXT_EXT = {
    ".py", ".mjs", ".js", ".cjs", ".ts", ".json", ".jsonl", ".md", ".txt",
    ".csv", ".tsv", ".yaml", ".yml", ".toml", ".ps1", ".sh", ".bat", ".cmd",
    ".log", ".cfg", ".ini", ".html",
}
SKIP_PARTS = {"__pycache__", ".git", "node_modules"}
MAX_BYTES = 8 * 1024 * 1024
TARGET_RE = re.compile(r"(?<![0-9])(" + "|".join(str(t) for t in TARGETS) + r")(?![0-9])")
SEED_BLOCK_RE = re.compile(
    r"(?i)\b(seeds?|seed_list|seed_ids?|episode_seeds?|seed_values|seed_pool)\b"
    r"[^\[\]\n]{0,60}[=:]\s*\["
)
RANGE_RE = re.compile(r"range\(\s*(-?\d+)\s*,\s*(-?\d+)(?:\s*,\s*(-?\d+))?\s*\)")

structured: list[dict[str, Any]] = []
ranges_hits: list[dict[str, Any]] = []
prior_seed_values: set[int] = set()
prior_provenance: list[dict[str, Any]] = []
prior_ranges: list[dict[str, Any]] = []
parse_warnings: list[str] = []
candidates: list[dict[str, Any]] = []
scanned: list[str] = []
skipped_names: list[dict[str, str]] = []
filename_candidates: list[dict[str, Any]] = []


def snippet(line: str, start: int | None = None, end: int | None = None, width: int = 70) -> str:
    line = line.strip()
    if start is None or end is None or len(line) <= 2 * width + 16:
        return line[: 2 * width] + ("..." if len(line) > 2 * width else "")
    # Position in the stripped line is approximate; slide a bounded window.
    i = line.find(line[start:end].strip()) if end <= len(line) else 0
    i = max(0, i)
    lo = max(0, i - width)
    hi = min(len(line), i + (end - start) + width)
    return ("..." if lo > 0 else "") + line[lo:hi] + ("..." if hi < len(line) else "")


def _signed_int(node: ast.AST) -> int | None:
    if isinstance(node, ast.UnaryOp) and isinstance(node.op, ast.USub):
        v = _signed_int(node.operand)
        return -v if v is not None else None
    if isinstance(node, ast.UnaryOp) and isinstance(node.op, ast.UAdd):
        return _signed_int(node.operand)
    if isinstance(node, ast.Constant) and type(node.value) is int:
        return node.value
    return None


def _range_tuple(node: ast.AST) -> tuple[int, int | None, int] | None:
    if isinstance(node, ast.Call):
        f = node.func
        name = f.id if isinstance(f, ast.Name) else (f.attr if isinstance(f, ast.Attribute) else "")
        if name in ("list", "tuple", "sorted") and len(node.args) == 1:
            return _range_tuple(node.args[0])
        if name == "range":
            vals = []
            for a in node.args:
                v = _signed_int(a)
                if v is None:
                    return None
                vals.append(v)
            if 1 <= len(vals) <= 3:
                return (vals[0], vals[1] if len(vals) > 1 else None, vals[2] if len(vals) > 2 else 1)
    return None


def range_members(start: int, stop: int | None, step: int) -> list[int]:
    if stop is None or step == 0:
        return []
    if step > 0:
        return [t for t in TARGETS if start <= t < stop and (t - start) % step == 0]
    return [t for t in TARGETS if stop < t <= start and (start - t) % (-step) == 0]


def _add_structured(seed: int, kind: str, detail: str, rel: str, line: int | None) -> None:
    structured.append({"seed": seed, "file": rel, "line": line, "kind": kind, "detail": detail})


def _record_values(ints: list[int], rngs: list[tuple[int, int | None, int]],
                   kind: str, detail: str, rel: str, line: int | None) -> None:
    for v in ints:
        if v in TARGET_SET:
            _add_structured(v, kind, detail, rel, line)
        if 1000 <= v <= 999999:
            prior_seed_values.add(v)
        if 8000 <= v <= 8700:
            prior_provenance.append({"value": v, "file": rel, "line": line, "kind": kind, "detail": detail})
    for start, stop, step in rngs:
        if 8000 <= start <= 8700:
            prior_ranges.append({"file": rel, "line": line, "kind": kind, "detail": detail, "range": [start, stop, step]})
        covered = range_members(start, stop, step)
        if covered:
            ranges_hits.append({
                "seeds": covered, "file": rel, "line": line, "kind": kind,
                "detail": detail, "range": [start, stop, step],
            })


def _value_ints_ranges(node: ast.AST) -> tuple[list[int], list[tuple[int, int | None, int]]]:
    ints: list[int] = []
    rngs: list[tuple[int, int | None, int]] = []
    if isinstance(node, (ast.List, ast.Tuple, ast.Set)):
        for elt in node.elts:
            v = _signed_int(elt)
            if v is not None:
                ints.append(v)
            else:
                r = _range_tuple(elt)
                if r is not None:
                    rngs.append(r)
        return ints, rngs
    v = _signed_int(node)
    if v is not None:
        return [v], []
    r = _range_tuple(node)
    if r is not None:
        return [], [r]
    return [], []


def _seedish(name: str) -> bool:
    return "seed" in name.lower()


def scan_python(text: str, rel: str) -> None:
    try:
        tree = ast.parse(text)
    except SyntaxError as exc:
        parse_warnings.append("%s: python parse failed: %s" % (rel, exc))
        return
    for node in ast.walk(tree):
        if isinstance(node, ast.Assign):
            for tgt in node.targets:
                if isinstance(tgt, ast.Name) and _seedish(tgt.id):
                    ints, rngs = _value_ints_ranges(node.value)
                    _record_values(ints, rngs, "python_seed_assignment", tgt.id, rel, node.lineno)
        elif isinstance(node, ast.AnnAssign):
            if isinstance(node.target, ast.Name) and _seedish(node.target.id) and node.value is not None:
                ints, rngs = _value_ints_ranges(node.value)
                _record_values(ints, rngs, "python_seed_annotation", node.target.id, rel, node.lineno)
        elif isinstance(node, ast.For):
            if isinstance(node.target, ast.Name) and _seedish(node.target.id):
                ints, rngs = _value_ints_ranges(node.iter)
                _record_values(ints, rngs, "python_for_seed", node.target.id, rel, node.lineno)
        elif isinstance(node, ast.keyword):
            if node.arg and _seedish(node.arg):
                ints, rngs = _value_ints_ranges(node.value)
                _record_values(ints, rngs, "python_seed_keyword", node.arg + "=", rel, getattr(node.value, "lineno", None))
        elif isinstance(node, ast.Call):
            f = node.func
            name = f.attr if isinstance(f, ast.Attribute) else (f.id if isinstance(f, ast.Name) else "")
            if _seedish(name):
                ints, rngs = [], []
                for a in node.args:
                    v = _signed_int(a)
                    if v is not None:
                        ints.append(v)
                    else:
                        r = _range_tuple(a)
                        if r is not None:
                            rngs.append(r)
                _record_values(ints, rngs, "python_seed_call", name + "(...)", rel, node.lineno)
        elif isinstance(node, ast.Dict):
            for k, v in zip(node.keys, node.values):
                if isinstance(k, ast.Constant) and isinstance(k.value, str):
                    ks = k.value
                    if _seedish(ks):
                        ints, rngs = _value_ints_ranges(v)
                        _record_values(ints, rngs, "python_seed_dict_field", ks, rel, k.lineno)
                    if ks in TARGET_STR and isinstance(v, (ast.Dict, ast.List)):
                        _add_structured(int(ks), "python_per_seed_dict_key", '"%s": <mapping>' % ks, rel, k.lineno)
        elif isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            a = node.args
            pos = list(a.posonlyargs) + list(a.args)
            for arg, default in zip(pos[len(pos) - len(a.defaults):], a.defaults):
                if _seedish(arg.arg):
                    ints, rngs = _value_ints_ranges(default)
                    _record_values(ints, rngs, "python_seed_default", arg.arg, rel, getattr(default, "lineno", node.lineno))
            for arg, default in zip(a.kwonlyargs, a.kw_defaults):
                if default is not None and _seedish(arg.arg):
                    ints, rngs = _value_ints_ranges(default)
                    _record_values(ints, rngs, "python_seed_default", arg.arg, rel, getattr(default, "lineno", node.lineno))


def _json_seed_values(obj: Any) -> tuple[list[int], list[str]]:
    ints: list[int] = []
    strs: list[str] = []

    def rec(o: Any, depth: int) -> None:
        if depth > 5:
            return
        if type(o) is int:
            ints.append(o)
        elif isinstance(o, str):
            strs.append(o)
        elif isinstance(o, list):
            for x in o:
                rec(x, depth + 1)
        elif isinstance(o, dict):
            for k, v in o.items():
                if isinstance(k, str) and k.lstrip("-").isdigit():
                    ints.append(int(k))
                rec(v, depth + 1)

    rec(obj, 0)
    return ints, strs


def scan_json(text: str, rel: str) -> None:
    try:
        data = json.loads(text)
    except Exception as exc:  # noqa: BLE001
        parse_warnings.append("%s: json parse failed: %s" % (rel, type(exc).__name__))
        return

    def walk(o: Any) -> None:
        if isinstance(o, dict):
            for k, v in o.items():
                ks = k if isinstance(k, str) else str(k)
                if _seedish(ks):
                    ints, strs = _json_seed_values(v)
                    for val in ints:
                        _record_values([val], [], "json_seed_field", ks, rel, None)
                    for s in strs:
                        for m in TARGET_RE.finditer(s):
                            _add_structured(int(m.group(1)), "json_seed_field_string", '%s: "%s"' % (ks, s[:60]), rel, None)
                if ks in TARGET_STR and isinstance(v, (dict, list)):
                    _add_structured(int(ks), "json_per_seed_key", '"%s": <mapping/list>' % ks, rel, None)
                walk(v)
        elif isinstance(o, list):
            for x in o:
                walk(x)

    walk(data)


def scan_text(text: str, rel: str) -> None:
    """Literal candidates plus line/block-level seed context for every text file."""
    in_block = False
    depth = 0
    for i, line in enumerate(text.split("\n"), 1):
        if not in_block:
            m = SEED_BLOCK_RE.search(line)
            if m:
                in_block = True
                depth = line.count("[") - line.count("]")
        block_line = in_block
        if block_line or re.search(r"(?i)seed", line):
            for rm in RANGE_RE.finditer(line):
                nb = block_line or bool(re.search(r"(?i)seed", line[max(0, rm.start() - 40):rm.start()]))
                if not nb:
                    continue
                start, stop = int(rm.group(1)), int(rm.group(2))
                step = int(rm.group(3) or 1)
                covered = range_members(start, stop, step)
                if covered:
                    ranges_hits.append({
                        "seeds": covered, "file": rel, "line": i, "kind": "text_seed_range",
                        "detail": snippet(line), "range": [start, stop, step],
                    })
        for m in TARGET_RE.finditer(line):
            seed = int(m.group(1))
            l = m.start()
            while l > 0 and (line[l - 1].isalnum() or line[l - 1] in "._"):
                l -= 1
            r = m.end()
            while r < len(line) and (line[r].isalnum() or line[r] in "._"):
                r += 1
            after = line[m.end():]
            candidates.append({
                "seed": seed,
                "file": rel,
                "line": i,
                "snippet": snippet(line, m.start(), m.end()),
                "token": line[l:r][:80],
                "seed_word_on_line": bool(re.search(r"(?i)seed", line)),
                "in_seed_block": block_line,
                "quoted_key": bool(re.match(r"^\s*[\"']\s*:", after)),
                "line_raw": line,
            })
        if in_block:
            depth += line.count("[") - line.count("]")
            if depth <= 0:
                in_block = False
                depth = 0


def main() -> int:
    files = sorted(p for p in ROOT.rglob("*") if p.is_file())
    csv_series_col: dict[str, int | None] = {}
    for p in files:
        if p.suffix.lower() == ".csv":
            try:
                rel0 = p.relative_to(ROOT).as_posix()
                if rel0.split("/")[0] == SELF_NAME:
                    continue
                header = p.read_bytes()[:4096].decode("utf-8-sig", errors="replace").split("\n", 1)[0]
                cols = [h.strip().strip('"') for h in header.split(",")]
                csv_series_col[rel0] = cols.index("series_index") if "series_index" in cols else None
            except Exception:  # noqa: BLE001
                pass
    for p in files:
        try:
            rel_path = p.relative_to(ROOT)
        except ValueError:
            continue
        if rel_path.parts and rel_path.parts[0] == SELF_NAME:
            continue
        rel = rel_path.as_posix()
        for part in rel_path.parts:
            for m in TARGET_RE.finditer(part):
                filename_candidates.append({
                    "seed": int(m.group(1)), "file": rel, "part": part,
                    "seed_word_in_name": bool(re.search(r"(?i)seed", part)),
                })
        if any(part in SKIP_PARTS for part in rel_path.parts):
            skipped_names.append({"file": rel, "reason": "cache/dependency-dir"})
            continue
        if p.suffix.lower() not in TEXT_EXT:
            skipped_names.append({"file": rel, "reason": "non-text ext %s" % (p.suffix or "<none>")})
            continue
        try:
            size = p.stat().st_size
        except OSError:
            skipped_names.append({"file": rel, "reason": "stat failed"})
            continue
        if size > MAX_BYTES:
            skipped_names.append({"file": rel, "reason": "larger than %d bytes" % MAX_BYTES})
            continue
        try:
            raw = p.read_bytes()
        except OSError:
            skipped_names.append({"file": rel, "reason": "read failed"})
            continue
        text = raw.decode("utf-8-sig", errors="replace")
        scanned.append(rel)
        scan_text(text, rel)
        if p.suffix.lower() == ".py":
            scan_python(text, rel)
        if p.suffix.lower() == ".json":
            scan_json(text, rel)

    structured.sort(key=lambda h: (h["file"], h["line"] or 0, h["seed"], h["kind"]))
    ranges_hits.sort(key=lambda h: (h["file"], h["line"] or 0))
    keys_struct = {(h["file"], h["seed"]) for h in structured}
    kinds_by_key: dict[tuple[str, int], set[str]] = defaultdict(set)
    for h in structured:
        kinds_by_key[(h["file"], h["seed"])].add(h["kind"])

    occurrences: list[dict[str, Any]] = []
    for c in candidates:
        key = (c["file"], c["seed"])
        quote_key = c.pop("quoted_key")
        if key in keys_struct:
            cls, why = "seed_context", "structured seed declaration/identifier: " + ",".join(sorted(kinds_by_key[key]))
        elif re.search(r"(?i)seed", c["token"]):
            cls, why = "seed_context", "target digits are part of a seed-named token/identifier"
        elif c["in_seed_block"]:
            cls, why = "seed_context", "literal inside a seed list block"
        elif c["seed_word_on_line"]:
            cls, why = "seed_context", "literal on a line carrying a seed token"
        elif quote_key:
            cls, why = "seed_context", "quoted target key (per-seed mapping key)"
        else:
            tok = c["token"]
            sidx = csv_series_col.get(c["file"])
            cols = c.get("line_raw", "").split(",") if sidx is not None else []
            if re.fullmatch(r"\d+\.\d+(?:[eE][+-]?\d+)?", tok) or re.fullmatch(r"\d+(?:\.\d+)?[eE][+-]?\d+", tok):
                cls, why = "numeric_other", "float/scientific value, no seed context"
            elif sidx is not None and sidx < len(cols) and cols[sidx].strip() == tok:
                cls, why = "numeric_other", "series_index column of a TSB-AD test-score CSV (row ordinal, not a seed)"
            elif '"series_index"' in c.get("line_raw", "") or "'series_index'" in c.get("line_raw", ""):
                cls, why = "numeric_other", "series_index field of a TSB-AD test-score JSON record (row ordinal, not a seed)"
            elif re.search(r"[A-Za-z_]", tok):
                cls, why = "numeric_other", "alphanumeric/hex-like token (e.g. hash/uuid/date), no seed context"
            else:
                cls, why = "numeric_integer_no_seed_context", "plain integer, no seed context on line; inspect snippet"
        occurrences.append({
            "seed": c["seed"], "file": c["file"], "line": c["line"], "snippet": c["snippet"],
            "token": c["token"], "classification": cls, "reason": why,
        })
    for fc in filename_candidates:
        cls = "seed_context" if fc["seed_word_in_name"] else "numeric_integer_no_seed_context"
        occurrences.append({
            "seed": fc["seed"], "file": fc["file"], "line": None,
            "snippet": "path part: " + fc["part"], "token": fc["part"],
            "classification": cls,
            "reason": "seed-named file/path part" if cls == "seed_context" else "plain numeric path part; inspect",
        })
    occurrences.sort(key=lambda o: (o["file"], o["line"] or 0, o["seed"]))

    conflicts = [o for o in occurrences if o["classification"] == "seed_context"] + list(ranges_hits)
    per_seed = {}
    for t in TARGETS:
        per_seed[str(t)] = {
            "seed_context_hits": sum(1 for o in occurrences if o["seed"] == t and o["classification"] == "seed_context")
            + sum(1 for h in ranges_hits if t in h["seeds"]),
            "other_numeric_occurrences": sum(1 for o in occurrences if o["seed"] == t and o["classification"] != "seed_context"),
        }
    verdict = "clean" if not conflicts and not any(o["classification"] == "numeric_integer_no_seed_context" for o in occurrences) else ("conflict" if conflicts else "needs_review")
    report = {
        "audit": "H71 fresh blind seed reservation audit 8401-8406",
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "root": "research-temporal-sandbox/experiments",
        "excluded": [SELF_NAME + " (this experiment directory)"],
        "targets": TARGETS,
        "verdict": verdict,
        "method": {
            "literalRegex": TARGET_RE.pattern,
            "python": "ast: seed-named assignments/annotations, Dict fields, keyword args, calls, for-targets, function defaults; list/tuple constants and range(...) membership; also plain-text line/block scan of every text file",
            "json": "recursive parse: keys containing 'seed' (ints/strings), per-seed mapping keys whose value is dict/list; also plain-text scan",
            "otherText": "line/block scan: seed-named list blocks, seed token on same line, quoted numeric keys; range(...) coverage on seed lines",
            "nonPythonOrJsonStructured": "not AST-parsed; regex line/block scan only",
            "textExtensionsScanned": sorted(TEXT_EXT),
            "maxBytes": MAX_BYTES,
        },
        "scope": {
            "filesScanned": len(scanned),
            "skippedNonTextFiles": len(skipped_names),
            "skippedNote": "binary/wheel/cache files are not parsed; their path names were still checked for the target literals",
            "parseWarnings": parse_warnings,
        },
        "summary": {
            "perSeed": per_seed,
            "totalLiteralOccurrences": len(occurrences),
            "seedContextOccurrences": sum(1 for o in occurrences if o["classification"] == "seed_context"),
            "rangeContextHits": len(ranges_hits),
            "plainIntegerNeedsReview": sum(1 for o in occurrences if o["classification"] == "numeric_integer_no_seed_context"),
        },
        "conflicts": conflicts,
        "rangeContextHits": ranges_hits,
        "occurrences": occurrences,
        "priorSeedValuesFoundInSeedContexts": sorted(v for v in prior_seed_values if v not in TARGET_SET),
        "priorSeedProvenanceNearBand8000to8700": prior_provenance,
        "priorSeedRangesNearBand8000to8700": prior_ranges,
        "structuredHits": structured,
        "manualReview": [],
    }
    out = HERE / "seed_audit.json"
    out.write_text(json.dumps(report, ensure_ascii=False, indent=2, allow_nan=False) + "\n", encoding="utf-8", newline="\n")
    print("verdict:", verdict)
    print("files scanned:", len(scanned), "skipped non-text:", len(skipped_names))
    print("literal occurrences:", len(occurrences), "structured hits:", len(structured), "range hits:", len(ranges_hits))
    print("summary:", json.dumps(report["summary"], ensure_ascii=False))
    print("prior seed values (1000..999999):", report["priorSeedValuesFoundInSeedContexts"][:80])
    print("parse warnings:", len(parse_warnings), parse_warnings[:5])
    for o in occurrences[:60]:
        print("OCC", o["seed"], o["classification"], o["file"], o["line"], "|", o["snippet"][:110])
    for h in ranges_hits[:20]:
        print("RANGE", h)
    return 0


if __name__ == "__main__":
    sys.exit(main())
