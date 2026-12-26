#!/usr/bin/env python
"""Compute official TSB-AD metrics for the frozen P54 taxi scores.

The labels and score vector cover the official test suffix (index >= 2579),
which is the only region where P54 is allowed to score (it fits on the prefix
only).  The sliding window is the official TSB-AD `find_length_rank` window.
"""

from __future__ import annotations

import csv
import json
import platform
import sys
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd
from TSB_AD.evaluation.metrics import get_metrics
from TSB_AD.utils.slidingWindows import find_length_rank

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
CSV = ROOT / "data" / "external" / "TSB-AD-U" / "006_NAB_id_6_Traffic_tr_2579_1st_5839.csv"
OUT = HERE / "out"
SCORES = OUT / "p54-taxi-test-scores.csv"
P54_JSON = OUT / "p54-taxi.json"


def main() -> int:
    df = pd.read_csv(CSV)
    labels = df["Label"].astype(int).to_numpy()
    train_index = int(CSV.name.split(".")[0].split("_")[-3])
    labels_test = labels[train_index:]
    window = int(find_length_rank(df.iloc[:, 0:-1].values.astype(float), rank=1))

    rows = list(csv.DictReader(SCORES.open(encoding="utf-8")))
    if len(rows) != len(labels_test):
        raise AssertionError(f"{len(rows)} scores != {len(labels_test)} test labels")
    score = np.array([float(r["score"]) for r in rows], dtype=float)
    label = np.array([int(r["label"]) for r in rows], dtype=int)
    alert = np.array([int(r["alert"]) for r in rows], dtype=bool)
    if not np.array_equal(label, labels_test):
        raise AssertionError("score CSV labels differ from TSB-AD CSV suffix labels")
    if not np.isfinite(score).all():
        raise AssertionError("non-finite P54 score")

    # TSB-AD's get_metrics expects the threshold-dependent pred aligned with
    # the score.  VUS-PR is threshold independent; for pred we use the frozen
    # P54 alert flags (instead of the upstream mean+3sd rule) and record it.
    metrics = get_metrics(score, label, slidingWindow=window, pred=alert)
    metrics = {k: (float(v) if isinstance(v, (int, float, np.floating, np.integer)) else v)
               for k, v in metrics.items()}
    p54 = json.loads(P54_JSON.read_text(encoding="utf-8"))
    out = {
        "pilot": "H58-P54-official-VUS-PR",
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "python": sys.version,
        "platform": platform.platform(),
        "test_region": {
            "train_index": train_index,
            "test_rows": int(len(labels_test)),
            "test_positives": int(labels_test.sum()),
            "sliding_window": window,
        },
        "score_definition": "score=-log10(one-sided NB2 tail p on observed side), test segment only",
        "pred_definition": "frozen P54 alert (|z|>1.5 and p<3e-5)",
        "metrics": metrics,
        "p54_summary": p54["summary"],
        "p54_fit": p54["fit"],
        "p54_timing": p54["timing"],
    }
    path = OUT / "p54-taxi-official-metrics.json"
    path.write_text(json.dumps(out, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(json.dumps({"metrics": metrics, "test_region": out["test_region"],
                      "output": str(path)}, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
