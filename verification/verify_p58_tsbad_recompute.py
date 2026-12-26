#!/usr/bin/env python
"""Independent P58 recomputation from original data, labels, and saved scores.

Read-only with respect to the reviewed evidence. Uses the independent venv's
TSB_AD package and official get_metrics. Prints a compact JSON result.
"""
from __future__ import annotations

import csv
import hashlib
import importlib.metadata as md
import json
import math
import statistics
import sys
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.preprocessing import MinMaxScaler
from TSB_AD.evaluation.metrics import get_metrics
from TSB_AD.utils.slidingWindows import find_length_rank

ROOT = Path(__file__).resolve().parents[1]
EXP = ROOT / "experiments" / "tsbad-001"
OUT = EXP / "out"
DATA = ROOT / "data" / "external" / "TSB-AD-U" / "006_NAB_id_6_Traffic_tr_2579_1st_5839.csv"
EVAL_LIST = ROOT / "data" / "external" / "official_splits" / "TSB-AD-U-Eva.csv"
P54_CSV = OUT / "p54-taxi-test-scores.csv"
P54_JSON = OUT / "p54-taxi.json"
BASE_JSON = OUT / "tsbad-baselines.json"
P54_METRICS_JSON = OUT / "p54-taxi-official-metrics.json"


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def events(labels: np.ndarray) -> list[tuple[int, int]]:
    starts = np.flatnonzero((labels == 1) & np.r_[True, labels[:-1] == 0])
    ends = np.flatnonzero((labels == 1) & np.r_[labels[1:] == 0, True])
    return [(int(a), int(b)) for a, b in zip(starts, ends)]


def scale_pred(raw: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    scaled = MinMaxScaler(feature_range=(0, 1)).fit_transform(raw.reshape(-1, 1)).ravel()
    pred = scaled > (float(np.mean(scaled)) + 3.0 * float(np.std(scaled)))
    return scaled, pred


def metric_diff(got: dict, expected: dict) -> dict:
    keys = ["AUC-PR", "AUC-ROC", "VUS-PR", "VUS-ROC"]
    return {k: {"recomputed": float(got[k]), "saved": float(expected[k]),
                "abs_diff": abs(float(got[k]) - float(expected[k]))} for k in keys}


def main() -> int:
    df = pd.read_csv(DATA)
    values = df.iloc[:, 0:-1].to_numpy(dtype=float)
    labels = df["Label"].to_numpy(dtype=int)
    name = DATA.name
    train_index = int(name.split(".")[0].split("_")[-3])
    ev = events(labels)
    eval_names = {x.strip() for x in EVAL_LIST.read_text(encoding="utf-8-sig").splitlines()}
    window = int(find_length_rank(values, rank=1))
    result = {
        "environment": {
            "python": sys.version.split()[0],
            "TSB-AD": md.version("TSB-AD"),
            "numpy": md.version("numpy"),
            "pandas": md.version("pandas"),
            "scikit-learn": md.version("scikit-learn"),
        },
        "data": {
            "sha256": sha256(DATA),
            "rows": int(len(values)),
            "positives": int(labels.sum()),
            "train_index": train_index,
            "train_rows": int(len(labels[:train_index])),
            "train_positives": int(labels[:train_index].sum()),
            "test_rows": int(len(labels[train_index:])),
            "test_positives": int(labels[train_index:].sum()),
            "events_0based_inclusive": ev,
            "event_lengths": [b - a + 1 for a, b in ev],
            "official_eval_list_contains_file": name in eval_names,
            "official_eval_list_match_line_1based": next(
                (i + 1 for i, x in enumerate(EVAL_LIST.read_text(encoding="utf-8-sig").splitlines()) if x.strip() == name),
                None,
            ),
            "find_length_rank_rank1": window,
        },
        "saved_hashes": {
            p.name: sha256(p)
            for p in [BASE_JSON, P54_JSON, P54_CSV, P54_METRICS_JSON]
        },
    }

    baselines = json.loads(BASE_JSON.read_text(encoding="utf-8"))
    recomputed = {}
    for model in ("IForest", "Sub_PCA"):
        entry = baselines["models"][model]["protocols"]
        raw_full = np.load(OUT / f"{model}.official_full.score.npy")
        scaled_full, pred_full = scale_pred(raw_full)
        got_full = get_metrics(
            scaled_full, labels, slidingWindow=window, pred=pred_full
        )
        split_path = OUT / ("IForest.split_full.score.npy" if model == "IForest" else "Sub_PCA.split_full.score.npy")
        raw_split = np.load(split_path)
        scaled_split, pred_split = scale_pred(raw_split)
        got_split = get_metrics(
            scaled_split[train_index:], labels[train_index:], slidingWindow=window,
            pred=pred_split[train_index:],
        )
        m = {
            "official_full": metric_diff(got_full, entry["official_full"]["metrics"]),
            "split_test": metric_diff(got_split, entry["split_test"]["metrics"]),
            "split_raw_shape": int(raw_split.shape[0]),
            "split_finite": bool(np.isfinite(raw_split).all()),
        }
        if model == "IForest":
            fixed = np.load(OUT / "IForest.split_fixed.score.npy")
            m["split_full_vs_split_fixed_max_abs_diff"] = float(np.max(np.abs(raw_split - fixed)))
        recomputed[model] = m
    result["baseline_metrics"] = recomputed

    p54 = json.loads(P54_JSON.read_text(encoding="utf-8"))
    with P54_CSV.open(encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))
    score = np.array([float(r["score"]) for r in rows])
    p = np.array([float(r["p"]) for r in rows])
    z = np.array([float(r["z"]) for r in rows])
    csv_labels = np.array([int(r["label"]) for r in rows], dtype=int)
    csv_idx = np.array([int(r["series_index"]) for r in rows], dtype=int)
    csv_alerts = np.array([int(r["alert"]) == 1 for r in rows], dtype=bool)
    re_alerts = (np.abs(z) > 1.5) & (p < 0.00003)
    inside_mask = csv_labels == 1
    tp = int(np.sum(csv_alerts & inside_mask))
    fp = int(np.sum(csv_alerts & ~inside_mask))
    outside = int(np.sum(~inside_mask))
    ev_results = []
    detected_delays = []
    for a, b in ev:
        hit = np.flatnonzero(csv_alerts & (csv_idx >= a) & (csv_idx <= b))
        detected = bool(hit.size)
        delay = int(csv_idx[hit[0]] - a) if detected else None
        ev_results.append({"start": a, "end": b, "detected": detected, "delay": delay})
        if detected:
            detected_delays.append(delay)
    pred_alerts = (np.abs(z) > 1.5) & (p < 0.00003)
    p54_official = json.loads(P54_METRICS_JSON.read_text(encoding="utf-8"))
    got_p54 = get_metrics(score, labels[train_index:], slidingWindow=window, pred=pred_alerts)
    result["p54"] = {
        "rows": len(rows),
        "alerts": int(csv_alerts.sum()),
        "alerts_match_rule": bool(np.array_equal(csv_alerts, re_alerts)),
        "tp": tp,
        "fp": fp,
        "outside": outside,
        "outside_rate": fp / outside,
        "detected": sum(1 for e in ev_results if e["detected"]),
        "events": ev_results,
        "median_delay": statistics.median(detected_delays),
        "rHat": p54["fit"]["rHat"],
        "rGrid_max": max(p54["design"]["rGrid"]),
        "train_labels_all_zero_from_source": bool(np.all(labels[:train_index] == 0)),
        "series_index_first_last": [int(csv_idx[0]), int(csv_idx[-1])],
        "labels_match_source_test": bool(np.array_equal(csv_labels, labels[train_index:])),
        "metrics_recomputed": {k: float(got_p54[k]) for k in ("AUC-PR", "AUC-ROC", "VUS-PR", "VUS-ROC")},
        "metrics_abs_diff": {
            k: abs(float(got_p54[k]) - float(p54_official["metrics"][k]))
            for k in ("AUC-PR", "AUC-ROC", "VUS-PR", "VUS-ROC")
        },
    }
    print(json.dumps(result, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
