#!/usr/bin/env python
"""Reproduce TSB-AD 1.5 IForest public-method defect and test the z-score fix."""
from __future__ import annotations

import json
import math
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.preprocessing import MinMaxScaler
from TSB_AD.evaluation.metrics import get_metrics
from TSB_AD.models.IForest import IForest
from TSB_AD.models.feature import Window
from TSB_AD.utils.slidingWindows import find_length_rank
from TSB_AD.utils.utility import invert_order, zscore

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data" / "external" / "TSB-AD-U" / "006_NAB_id_6_Traffic_tr_2579_1st_5839.csv"
OUT = ROOT / "experiments" / "tsbad-001" / "out"
df = pd.read_csv(DATA)
data = df.iloc[:, 0:-1].to_numpy(dtype=float)
labels = df["Label"].to_numpy(dtype=int)
cut = 2579
window = int(find_length_rank(data, rank=1))

clf = IForest(slidingWindow=100, n_estimators=200, max_features=1.0, n_jobs=1, random_state=0)
clf.fit(data[:cut])
naive = np.asarray(clf.decision_function(data)).ravel()
scaled_naive = MinMaxScaler(feature_range=(0, 1)).fit_transform(naive.reshape(-1, 1)).ravel()
pred_naive = scaled_naive > (np.mean(scaled_naive) + 3 * np.std(scaled_naive))
naive_metrics = get_metrics(
    scaled_naive[cut:], labels[cut:], slidingWindow=window, pred=pred_naive[cut:]
)

X_train_raw = Window(window=100).convert(data[:cut])
X_train_official = zscore(X_train_raw, axis=0, ddof=0)
mean = X_train_raw.mean(axis=0)
std = X_train_raw.std(axis=0, ddof=0)
X_all_raw = Window(window=100).convert(data)
X_all_fixed = np.nan_to_num((X_all_raw - mean) / std)
raw = invert_order(clf.detector_.decision_function(X_all_fixed)).ravel()
if raw.shape[0] < len(data):
    raw = np.array([raw[0]] * math.ceil((clf.slidingWindow - 1) / 2)
                   + list(raw) + [raw[-1]] * ((clf.slidingWindow - 1) // 2))
saved = np.load(OUT / "IForest.split_full.score.npy")

# Counterfactual wrong normalization: use statistics of the already standardized
# training matrix (rather than raw window columns) to normalize every raw window.
stdstd_mean = X_train_official.mean(axis=0)
stdstd_std = X_train_official.std(axis=0, ddof=0)
X_all_wrong = np.nan_to_num((X_all_raw - stdstd_mean) / stdstd_std)
wrong = invert_order(clf.detector_.decision_function(X_all_wrong)).ravel()
wrong = np.array([wrong[0]] * math.ceil((clf.slidingWindow - 1) / 2)
                 + list(wrong) + [wrong[-1]] * ((clf.slidingWindow - 1) // 2))
scaled_wrong = MinMaxScaler(feature_range=(0, 1)).fit_transform(wrong.reshape(-1, 1)).ravel()
pred_wrong = scaled_wrong > (np.mean(scaled_wrong) + 3 * np.std(scaled_wrong))
wrong_metrics = get_metrics(
    scaled_wrong[cut:], labels[cut:], slidingWindow=window, pred=pred_wrong[cut:]
)

scaled_fixed = MinMaxScaler(feature_range=(0, 1)).fit_transform(raw.reshape(-1, 1)).ravel()
pred_fixed = scaled_fixed > (np.mean(scaled_fixed) + 3 * np.std(scaled_fixed))
fixed_metrics = get_metrics(
    scaled_fixed[cut:], labels[cut:], slidingWindow=window, pred=pred_fixed[cut:]
)

out = {
    "data_shape": list(data.shape),
    "cut": cut,
    "window_100_training_shape": list(X_train_raw.shape),
    "fit_normalization_branch": "n_features == 1 => zscore(raw training windows, axis=0, ddof=0)",
    "training_standardized_mean_absmax": float(np.max(np.abs(X_train_official.mean(axis=0)))),
    "training_standardized_std_minmax": [float(X_train_official.std(axis=0).min()), float(X_train_official.std(axis=0).max())],
    "correct_transform_training_matches_fit_preprocessing_max_abs": float(np.max(np.abs(X_all_fixed[:len(X_train_official)] - X_train_official))),
    "raw_window_stats_range_mean": [float(mean.min()), float(mean.max())],
    "raw_window_stats_range_std_ddof0": [float(std.min()), float(std.max())],
    "stdstd_mean_absmax": float(np.max(np.abs(stdstd_mean))),
    "stdstd_std_minmax": [float(stdstd_std.min()), float(stdstd_std.max())],
    "correct_vs_wrong_max_abs_standardized_diff": float(np.max(np.abs(X_all_fixed - X_all_wrong))),
    "naive": {
        "shape": list(naive.shape), "unique": int(np.unique(naive).size),
        "std": float(np.std(naive)), "min": float(naive.min()), "max": float(naive.max()),
        "VUS-PR": float(naive_metrics["VUS-PR"]), "AUC-PR": float(naive_metrics["AUC-PR"]),
    },
    "fixed": {
        "shape": list(raw.shape), "finite": bool(np.isfinite(raw).all()),
        "std_test": float(np.std(raw[cut:])),
        "max_abs_diff_vs_saved_split_score": float(np.max(np.abs(raw - saved))),
        "VUS-PR": float(fixed_metrics["VUS-PR"]), "AUC-PR": float(fixed_metrics["AUC-PR"]),
    },
    "double_standardized_wrong": {
        "VUS-PR": float(wrong_metrics["VUS-PR"]), "AUC-PR": float(wrong_metrics["AUC-PR"]),
    },
}
print(json.dumps(out, indent=2))
