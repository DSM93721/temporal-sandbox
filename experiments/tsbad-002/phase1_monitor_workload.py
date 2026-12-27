#!/usr/bin/env python
"""H59 phase 1: cheap-monitor workload and event coverage on public NAB series.

Pre-registered monitor: official TSB-AD 1.5 IForest, fit only on each series'
official `tr_` prefix, score the full series with the training-window z-score
used by IForest.fit(), and evaluate the test suffix.  Top-q alarm budgets are
score-quantile based; labels are used only to score outcomes, never to fit or
to choose a threshold within a series.
"""

from __future__ import annotations

import hashlib
import io
import json
import math
import time
import zipfile
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd

from TSB_AD.models.IForest import IForest
from TSB_AD.models.feature import Window
from TSB_AD.utils.utility import invert_order


HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
ZIP = ROOT / "data" / "external" / "TSB-AD-U.zip"
EVA = ROOT / "data" / "external" / "official_splits" / "TSB-AD-U-Eva.csv"
OUT = HERE / "out"
OUT.mkdir(parents=True, exist_ok=True)

QS = [0.001, 0.005, 0.01, 0.02]


def events(labels: np.ndarray) -> list[dict]:
    out = []
    start = None
    for i, v in enumerate(labels.astype(int).tolist()):
        if v and start is None:
            start = i
        elif not v and start is not None:
            out.append({"start": start, "end": i - 1, "length": i - start})
            start = None
    if start is not None:
        out.append({"start": start, "end": len(labels) - 1, "length": len(labels) - start})
    return out


def episodes(mask: np.ndarray) -> list[dict]:
    out = []
    start = None
    for i, v in enumerate(mask.astype(bool).tolist()):
        if v and start is None:
            start = i
        elif not v and start is not None:
            out.append({"start": start, "end": i - 1, "length": i - start})
            start = None
    if start is not None:
        out.append({"start": start, "end": len(mask) - 1, "length": len(mask) - start})
    return out


def load_selected() -> list[dict]:
    inv = json.loads((HERE / "out" / "nab-inventory.json").read_text(encoding="utf-8"))["series"]
    selected = [
        r for r in inv
        if r["in_official_eva"] and r["positive_train"] == 0
        and r["nonnegative"] and r["integer_frac"] >= 0.9 and r["max"] < 1e6
    ]
    selected.sort(key=lambda r: r["file"])
    return selected


def score_prefix_iforest(data: np.ndarray, train_index: int) -> tuple[np.ndarray, dict]:
    train = data[:train_index]
    clf = IForest(
        slidingWindow=100, n_estimators=200, max_features=1.0,
        n_jobs=1, random_state=0,
    )
    clf.fit(train)
    Xtr = Window(window=100).convert(train)
    mean = Xtr.mean(axis=0)
    std = Xtr.std(axis=0, ddof=0)
    Xall = Window(window=100).convert(data)
    with np.errstate(divide="ignore", invalid="ignore"):
        Xall = (Xall - mean) / std
    Xall = np.nan_to_num(Xall)
    raw = invert_order(clf.detector_.decision_function(Xall)).ravel()
    if raw.shape[0] < len(data):
        left = math.ceil((clf.slidingWindow - 1) / 2)
        right = (clf.slidingWindow - 1) // 2
        raw = np.array([raw[0]] * left + list(raw) + [raw[-1]] * right)
    if raw.shape != (len(data),):
        raise AssertionError(f"score shape {raw.shape} != {len(data)}")
    return raw, {
        "fit": "official Iforest on prefix; score full series with training-window mean/std",
        "training_score_std": float(np.std(raw[:train_index])),
        "full_score_std": float(np.std(raw)),
        "finite": bool(np.isfinite(raw).all()),
    }


def main() -> int:
    started = time.perf_counter()
    selected = load_selected()
    names = [r["file"] for r in selected]
    eva_names = {x.strip() for x in EVA.read_text(encoding="utf-8-sig").splitlines() if x.strip()}
    for n in names:
        assert n in eva_names
    out = {
        "pilot": "H59-phase1-cheap-monitor-workload",
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "selection": {
            "source": "TSB-AD-U.zip NAB-derived CSV entries",
            "rules": "in TSB-AD-U-Eva.csv; no positive labels in train prefix; all values >=0; integer_frac >=0.9; max < 1e6",
            "files": names,
            "n_series": len(names),
        },
        "monitor": {
            "model": "TSB_AD.models.IForest.IForest (official 1.5)",
            "slidingWindow": 100, "n_estimators": 200, "max_features": 1.0,
            "random_state": 0, "fit_rows": "official filename tr_ prefix",
            "score": "trained-prefix IForest with fit-time window column z-score",
            "alarm_budget": "top-q score quantile on the test suffix; labels used only for evaluation",
            "qs": QS,
        },
        "series": {},
        "pooled": {},
        "timing": {},
    }
    all_labels = []
    all_scores = []
    all_series = []
    for row in selected:
        name = row["file"]
        with zipfile.ZipFile(ZIP) as z:
            member = next(m for m in z.namelist() if m.endswith("/" + name))
            raw_bytes = z.read(member)
        df = pd.read_csv(io.BytesIO(raw_bytes))
        data = df.iloc[:, 0:-1].values.astype(float)
        labels = df["Label"].astype(int).to_numpy()
        tr = int(name.split(".")[0].split("_")[-3])
        assert tr == row["train"]
        assert int(labels[:tr].sum()) == 0
        t0 = time.perf_counter()
        scores, diag = score_prefix_iforest(data, tr)
        elapsed = time.perf_counter() - t0
        test_scores = scores[tr:]
        test_labels = labels[tr:]
        ev = events(test_labels)
        ser = {
            "file": name,
            "sha256": hashlib.sha256(raw_bytes).hexdigest(),
            "n": int(len(labels)), "train": tr, "test": int(len(test_scores)),
            "test_events": ev, "n_events": len(ev),
            "test_positives": int(test_labels.sum()),
            "elapsed_s": elapsed, "score_diagnostics": diag,
            "curves": [],
            "scores_test_minmax": [float(test_scores.min()), float(test_scores.max())],
        }
        for q in QS:
            threshold = float(np.quantile(test_scores, 1.0 - q))
            alarm = test_scores >= threshold
            eps = episodes(alarm)
            hit_points = alarm & (test_labels == 1)
            outside_points = alarm & (test_labels == 0)
            covered = []
            for e in ev:
                covered.append(bool(hit_points[e["start"]:e["end"] + 1].any()))
            n_out = int((test_labels == 0).sum())
            curve = {
                "q": q,
                "threshold": threshold,
                "alarm_points": int(alarm.sum()),
                "alarm_actual_fraction": float(alarm.mean()),
                "episodes": len(eps),
                "episode_lengths": [e["length"] for e in eps],
                "events_detected": int(sum(covered)),
                "events_total": len(ev),
                "event_detected": covered,
                "outside_alarm_points": int(outside_points.sum()),
                "outside_points_total": n_out,
                "outside_alarm_rate": float(outside_points.sum() / n_out) if n_out else None,
                "point_precision": float(hit_points.sum() / alarm.sum()) if alarm.sum() else None,
            }
            ser["curves"].append(curve)
            all_labels.append(test_labels)
            all_scores.append((q, test_scores))
        out["series"][name] = ser
        print(f"{name} tr={tr} test={len(test_scores)} ev={len(ev)} "
              + " ".join(f"q={c['q']}:alm={c['alarm_points']},ep={c['episodes']},det={c['events_detected']}/{c['events_total']},out={c['outside_alarm_rate']:.4f}" for c in ser["curves"]))

    for q in QS:
        ev_total = 0
        ev_det = 0
        alarms = 0
        eps = 0
        tp = 0
        outside = 0
        outside_total = 0
        per_series = []
        for name in names:
            c = next(c for c in out["series"][name]["curves"] if c["q"] == q)
            ev_total += c["events_total"]
            ev_det += c["events_detected"]
            alarms += c["alarm_points"]
            eps += c["episodes"]
            tp += int(round(c["point_precision"] * c["alarm_points"])) if c["alarm_points"] else 0
            outside += c["outside_alarm_points"]
            outside_total += c["outside_points_total"]
            per_series.append({"file": name, **{k: c[k] for k in [
                "alarm_points", "episodes", "events_detected", "outside_alarm_rate"]}})
        out["pooled"][str(q)] = {
            "q": q, "events_detected": ev_det, "events_total": ev_total,
            "event_recall": ev_det / ev_total if ev_total else None,
            "alarm_points": alarms, "episodes": eps,
            "outside_alarm_points": outside, "outside_points_total": outside_total,
            "outside_alarm_rate": outside / outside_total if outside_total else None,
            "point_precision": tp / alarms if alarms else None,
            "per_series": per_series,
            "episode_upper_bound": eps,
        }
        print("POOLED", json.dumps(out["pooled"][str(q)][:1] if False else {k: out["pooled"][str(q)][k] for k in ["q", "events_detected", "events_total", "event_recall", "alarm_points", "episodes", "outside_alarm_rate", "point_precision"]}, ensure_ascii=False))
    out["timing"] = {"elapsed_s": time.perf_counter() - started, "budget_s": 600}
    path = OUT / "phase1.json"
    path.write_text(json.dumps(out, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(json.dumps({"evidence": str(path.relative_to(ROOT)), "elapsed_s": out["timing"]["elapsed_s"]}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
