#!/usr/bin/env python
"""Compare P54 original evidence with isolated full replay, excluding clocks/paths."""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
orig = json.loads((ROOT / "experiments/tsbad-001/out/p54-taxi.json").read_text(encoding="utf-8"))
replay = json.loads((ROOT / "verification/verify-p54-replay-out/p54-taxi.json").read_text(encoding="utf-8"))
for obj in (orig, replay):
    obj.pop("generated_at_utc", None)
    obj.pop("timing", None)
print(json.dumps({
    "json_equal_excluding_wallclock": orig == replay,
    "replay_summary": replay["summary"],
    "replay_fit": replay["fit"],
}, indent=2))
a = pd.read_csv(ROOT / "experiments/tsbad-001/out/p54-taxi-test-scores.csv")
b = pd.read_csv(ROOT / "verification/verify-p54-replay-out/p54-taxi-test-scores.csv")
cols = ["series_index", "value", "label", "mu", "r", "z", "p", "score", "alert"]
out = {}
for c in cols:
    if a[c].dtype == object:
        out[c] = {"exact": bool((a[c].astype(str) == b[c].astype(str)).all())}
    else:
        out[c] = {"arrays_equal": bool(np.array_equal(a[c].to_numpy(), b[c].to_numpy())),
                  "max_abs_diff": float(np.max(np.abs(a[c].to_numpy() - b[c].to_numpy())))}
print(json.dumps(out, indent=2))
