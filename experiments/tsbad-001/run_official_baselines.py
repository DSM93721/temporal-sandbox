#!/usr/bin/env python
"""H58: reproduce official TSB-AD lightweight baselines on NAB_id_6.

Uses the official TSB-AD 1.5 package:
  * official TSB-AD-U-Eva.csv membership (checked by caller);
  * official `run_Unsupervise_AD` + `Optimal_Uni_algo_HP_dict`;
  * official `find_length_rank(data, rank=1)` sliding window;
  * official `get_metrics` (includes VUS-PR).

Two protocols are recorded:
  official_full   - exactly the upstream `main.py` path (fit on full series,
                    evaluate full-series labels);
  split_test      - official model class, fit on the filename's `tr_2579`
                    prefix only, score the full series, evaluate labels at
                    index >= 2579.  This is the split-honoring comparison
                    needed for P54, which never sees the test prefix.

The official `main.py` fits unsupervised baselines on the full series.  The
separate split_test numbers are therefore labelled as a variant, not as the
upstream leaderboard protocol.
"""

from __future__ import annotations

import hashlib
import json
import math
import platform
import random
import sys
import time
from datetime import datetime, timezone
from importlib import metadata
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.preprocessing import MinMaxScaler

from TSB_AD.HP_list import Optimal_Uni_algo_HP_dict
from TSB_AD.evaluation.metrics import get_metrics
from TSB_AD.model_wrapper import run_Unsupervise_AD
from TSB_AD.utils.slidingWindows import find_length_rank


HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
DATA_PATH = (
    ROOT
    / "data"
    / "external"
    / "TSB-AD-U"
    / "006_NAB_id_6_Traffic_tr_2579_1st_5839.csv"
)
EVAL_LIST = ROOT / "data" / "external" / "official_splits" / "TSB-AD-U-Eva.csv"
OUT_DIR = HERE / "out"
OUT_DIR.mkdir(parents=True, exist_ok=True)


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def contiguous_events(labels: np.ndarray) -> list[dict]:
    events: list[dict] = []
    start = None
    for i, v in enumerate(labels.astype(int).tolist()):
        if v and start is None:
            start = i
        elif not v and start is not None:
            events.append({"start": start, "end": i - 1, "length": i - start})
            start = None
    if start is not None:
        events.append({"start": start, "end": len(labels) - 1, "length": len(labels) - start})
    return events


def merge_events(events: list[dict]) -> list[dict]:
    if not events:
        return []
    merged = [dict(events[0])]
    for e in events[1:]:
        last = merged[-1]
        if e["start"] <= last["end"] + 1:
            last["end"] = e["end"]
            last["length"] = last["end"] - last["start"] + 1
        else:
            merged.append(dict(e))
    return merged


def scaler_and_pred(score: np.ndarray):
    scaled = MinMaxScaler(feature_range=(0, 1)).fit_transform(
        score.reshape(-1, 1)
    ).ravel()
    pred = scaled > (float(np.mean(scaled)) + 3.0 * float(np.std(scaled)))
    return scaled, pred


def finite_metrics(metrics: dict) -> dict:
    out = {}
    for k, v in metrics.items():
        if isinstance(v, (int, float, np.floating, np.integer)):
            f = float(v)
            out[k] = f if math.isfinite(f) else None
        else:
            out[k] = v
    return out


def main() -> int:
    random.seed(2024)
    np.random.seed(2024)

    assert DATA_PATH.exists(), DATA_PATH
    assert EVAL_LIST.exists(), EVAL_LIST
    eval_names = {line.strip() for line in EVAL_LIST.read_text(encoding="utf-8-sig").splitlines()}
    if DATA_PATH.name not in eval_names:
        raise AssertionError(f"{DATA_PATH.name} is not in official {EVAL_LIST.name}")

    df = pd.read_csv(DATA_PATH)
    data = df.iloc[:, 0:-1].values.astype(float)
    labels = df["Label"].astype(int).to_numpy()
    filename = DATA_PATH.name
    train_index = int(filename.split(".")[0].split("_")[-3])
    window = int(find_length_rank(data, rank=1))
    assert len(data) == len(labels)
    assert labels.astype(bool).sum() > 0
    if not (0 < train_index < len(data)):
        raise AssertionError(f"bad train_index {train_index}")

    print(json.dumps({
        "rows": len(data),
        "positives": int(labels.sum()),
        "train_index": train_index,
        "test_rows": len(data) - train_index,
        "sliding_window": window,
        "label_events": merge_events(contiguous_events(labels)),
    }, ensure_ascii=False))

    results: dict = {
        "pilot": "H58-TSBAD-001",
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "python": sys.version,
        "platform": platform.platform(),
        # Only the basename and user arguments: never persist a local path.
        "argv": [Path(sys.argv[0]).name, *sys.argv[1:]],
        "data": {
            "path": str(DATA_PATH.relative_to(ROOT)),
            "sha256": sha256_file(DATA_PATH),
            "rows": int(len(data)),
            "positives": int(labels.sum()),
            "train_index": train_index,
            "test_rows": int(len(data) - train_index),
            "test_positives": int(labels[train_index:].sum()),
            "sliding_window": window,
            "official_eval_list_contains_file": True,
            "label_events_full": merge_events(contiguous_events(labels)),
            "label_events_test": merge_events(contiguous_events(labels[train_index:])),
        },
        "package": {
            "name": "TSB-AD",
            "version": metadata.version("TSB-AD"),
            "requires": metadata.requires("TSB-AD"),
        },
        "models": {},
    }
    # Record dep versions that matter; full freeze is written by the shell.
    results["versions"] = {
        pkg: metadata.version(pkg)
        for pkg in ["numpy", "pandas", "scikit-learn", "scipy", "statsmodels", "torch"]
        if _has_dist(pkg)
    }

    for name in ["IForest", "Sub_PCA"]:
        if name not in Optimal_Uni_algo_HP_dict:
            raise AssertionError(f"missing official optimal HP for {name}")
        hp = dict(Optimal_Uni_algo_HP_dict[name])
        entry: dict = {"official_hp": hp, "protocols": {}}
        t0 = time.perf_counter()
        raw = run_Unsupervise_AD(name, data, **hp)
        elapsed = time.perf_counter() - t0
        raw = np.asarray(raw).ravel()
        if raw.shape != (len(data),):
            raise AssertionError(f"{name}: score shape {raw.shape} != {(len(data),)}")
        scaled, pred = scaler_and_pred(raw)
        full = finite_metrics(get_metrics(scaled, labels, slidingWindow=window, pred=pred))
        test = finite_metrics(get_metrics(
            scaled[train_index:], labels[train_index:], slidingWindow=window,
            pred=pred[train_index:],
        ))
        entry["protocols"]["official_full"] = {
            "elapsed_s": elapsed,
            "shape": int(raw.shape[0]),
            "finite": bool(np.isfinite(raw).all()),
            "threshold_pred_count": int(pred.sum()),
            "metrics": full,
        }
        entry["protocols"]["official_full_then_test_slice"] = {
            "note": "same official full-series scores/metrics sliced to test only (reference)",
            "metrics": test,
        }
        np.save(OUT_DIR / f"{name}.official_full.score.npy", raw)
        np.save(OUT_DIR / f"{name}.official_full.scaled.npy", scaled)
        results["models"][name] = entry

        # Strict split-honoring variant using the official model classes.
        if name == "IForest":
            from TSB_AD.models.IForest import IForest
            clf = IForest(
                slidingWindow=100, n_estimators=int(hp["n_estimators"]),
                max_features=1.0, n_jobs=1, random_state=0,
            )
        elif name == "Sub_PCA":
            from TSB_AD.models.PCA import PCA
            clf = PCA(slidingWindow=window, n_components=hp.get("n_components"), random_state=0)
        else:  # pragma: no cover
            raise AssertionError(name)

        t0 = time.perf_counter()
        clf.fit(data[:train_index])
        if name == "IForest":
            from TSB_AD.models.feature import Window
            from TSB_AD.utils.utility import invert_order

            naive = np.asarray(clf.decision_function(data)).ravel()
            naive_unique = int(np.unique(naive).size)
            naive_std = float(np.std(naive))
            # TSB-AD 1.5 IForest.decision_function() omits the fit-time
            # column z-score.  Reapply the training-window mean/std (ddof=0)
            # before asking the fitted sklearn detector for scores.
            X_train_raw = Window(window=100).convert(data[:train_index])
            mean = X_train_raw.mean(axis=0)
            std = X_train_raw.std(axis=0, ddof=0)
            X_all = Window(window=100).convert(data)
            with np.errstate(divide="ignore", invalid="ignore"):
                X_all = (X_all - mean) / std
            X_all = np.nan_to_num(X_all)
            raw_split_full = invert_order(clf.detector_.decision_function(X_all)).ravel()
            if raw_split_full.shape[0] < len(data):
                left = math.ceil((clf.slidingWindow - 1) / 2)
                right = (clf.slidingWindow - 1) // 2
                raw_split_full = np.array(
                    [raw_split_full[0]] * left
                    + list(raw_split_full)
                    + [raw_split_full[-1]] * right
                )
        else:
            raw_split_full = np.asarray(clf.decision_function(data)).ravel()
        elapsed_split = time.perf_counter() - t0
        if raw_split_full.shape != (len(data),):
            raise AssertionError(f"{name} split: shape {raw_split_full.shape}")
        scaled_split, pred_split = scaler_and_pred(raw_split_full)
        test_metrics = finite_metrics(get_metrics(
            scaled_split[train_index:], labels[train_index:],
            slidingWindow=window, pred=pred_split[train_index:],
        ))
        entry["protocols"]["split_test"] = {
            "note": (
                "fit on first train_index points only; score full series; evaluate test slice"
                + ("; IForest scoring re-applies fit-time window z-score" if name == "IForest" else "")
            ),
            "fit_rows": train_index,
            "elapsed_s": elapsed_split,
            "shape": int(raw_split_full.shape[0]),
            "finite": bool(np.isfinite(raw_split_full).all()),
            "metrics": test_metrics,
        }
        if name == "IForest":
            entry["protocols"]["split_test"]["upstream_decision_function_diagnostic"] = {
                "naive_via_public_decision_function_unique_std": naive_unique,
                "naive_via_public_decision_function_std": naive_std,
                "naive_constant": bool(naive_unique == 1 and naive_std < 1e-12),
                "interpretation": (
                    "TSB-AD 1.5 public decision_function omits the fit-time column z-score; "
                    "the constant naive scores are not used for metrics"
                ),
            }
        np.save(OUT_DIR / f"{name}.split_full.score.npy", raw_split_full)
        np.save(OUT_DIR / f"{name}.split_full.scaled.npy", scaled_split)
        print(json.dumps({
            "model": name,
            "homogeneous_hp": hp,
            "test_window": window,
            "official_full_vus_pr": full.get("VUS-PR"),
            "official_full_auc_pr": full.get("AUC-PR"),
            "split_test_vus_pr": test_metrics.get("VUS-PR"),
            "split_test_auc_pr": test_metrics.get("AUC-PR"),
            "elapsed_s": elapsed,
            "split_elapsed_s": elapsed_split,
        }, ensure_ascii=False))

    out_path = OUT_DIR / "tsbad-baselines.json"
    out_path.write_text(json.dumps(results, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    results["evidence_path"] = str(out_path)
    results["evidence_sha256"] = sha256_file(out_path)
    print(json.dumps({"evidence_path": str(out_path), "evidence_sha256": results["evidence_sha256"]}, ensure_ascii=False))
    return 0


def _has_dist(pkg: str) -> bool:
    try:
        metadata.version(pkg)
        return True
    except metadata.PackageNotFoundError:
        return False


if __name__ == "__main__":
    raise SystemExit(main())
