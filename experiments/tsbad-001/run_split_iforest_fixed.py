#!/usr/bin/env python
"""Split-honoring IForest with the official fit-time window z-scoring.

TSB-AD 1.5 `IForest.fit()` z-scores every 100-wide window column using the
training window matrix, but `IForest.decision_function()` does not repeat that
normalization.  Calling the public method on raw held-out data therefore gives
a constant score.  This script reproduces the official fit preprocessing
explicitly, fits on the official `tr_2579` prefix only, scores the full series
with those training-window statistics, and evaluates the test suffix with the
official get_metrics / VUS-PR.
"""

from __future__ import annotations

import json
import math
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.preprocessing import MinMaxScaler

from TSB_AD.evaluation.metrics import get_metrics
from TSB_AD.models.IForest import IForest
from TSB_AD.models.feature import Window
from TSB_AD.utils.slidingWindows import find_length_rank
from TSB_AD.utils.utility import invert_order, zscore


HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
DATA = ROOT / "data" / "external" / "TSB-AD-U" / "006_NAB_id_6_Traffic_tr_2579_1st_5839.csv"
OUT = HERE / "out"


def main() -> int:
    df = pd.read_csv(DATA)
    data = df.iloc[:, 0:-1].values.astype(float)
    labels = df["Label"].astype(int).to_numpy()
    train_index = int(DATA.name.split(".")[0].split("_")[-3])
    window = int(find_length_rank(data, rank=1))

    clf = IForest(
        slidingWindow=100, n_estimators=200, max_features=1.0, n_jobs=1,
        random_state=0,
    )
    clf.fit(data[:train_index])

    X_train_raw = Window(window=100).convert(data[:train_index])
    if X_train_raw.shape[1] != clf.detector_.n_features_in_:
        raise AssertionError((X_train_raw.shape, clf.detector_.n_features_in_))
    # Statistics from the raw training windows.  Official IForest.fit() then
    # feeds zscore(X_train_raw, axis=0, ddof=0) to sklearn; scoring must use
    # those same training statistics rather than the already-standardized
    # matrix's mean/std.
    mean = np.asarray(X_train_raw.mean(axis=0))
    std = np.asarray(X_train_raw.std(axis=0, ddof=0))
    X_all = Window(window=100).convert(data)
    with np.errstate(divide="ignore", invalid="ignore"):
        X_all = (X_all - mean) / std
    X_all = np.nan_to_num(X_all)
    raw = invert_order(clf.detector_.decision_function(X_all)).ravel()
    if raw.shape[0] < len(data):
        pad_left = math.ceil((clf.slidingWindow - 1) / 2)
        pad_right = (clf.slidingWindow - 1) // 2
        raw = np.array([raw[0]] * pad_left + list(raw) + [raw[-1]] * pad_right)
    if raw.shape != (len(data),):
        raise AssertionError(f"raw shape {raw.shape} != {(len(data),)}")

    scaled = MinMaxScaler(feature_range=(0, 1)).fit_transform(raw.reshape(-1, 1)).ravel()
    pred_full = scaled > (float(np.mean(scaled)) + 3.0 * float(np.std(scaled)))
    metrics_test = get_metrics(
        scaled[train_index:], labels[train_index:], slidingWindow=window,
        pred=pred_full[train_index:],
    )
    metrics_test = {k: (float(v) if isinstance(v, (int, float, np.floating, np.integer)) else v)
                    for k, v in metrics_test.items()}
    out = {
        "pilot": "H58-IForest-split-fixed-zscore",
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "note": "official fit-time zscore mirrored; fit prefix tr_2579 only; evaluate test suffix",
        "train_index": train_index,
        "test_rows": int(len(data) - train_index),
        "sliding_window": window,
        "fit_window": 100,
        "finite": bool(np.isfinite(raw).all()),
        "score_std_test": float(np.std(raw[train_index:])),
        "pred_count_test": int(pred_full[train_index:].sum()),
        "metrics": metrics_test,
    }
    path = OUT / "IForest-split-fixed-zscore.json"
    path.write_text(json.dumps(out, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    np.save(OUT / "IForest.split_fixed.score.npy", raw)
    print(json.dumps(out, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
