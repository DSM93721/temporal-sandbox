#!/usr/bin/env python
"""H59b: build four bounded packets from 026's q=.01 alarm episodes.

The public packet files contain no labels.  Labels are kept in a separate
hidden file for scoring only.
"""

from __future__ import annotations

import hashlib
import io
import json
import math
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
NAME = "026_NAB_id_26_Traffic_tr_624_1st_2261.csv"
OUT = HERE / "out"
OUT.mkdir(parents=True, exist_ok=True)


def episodes(mask: np.ndarray) -> list[tuple[int, int]]:
    out, start = [], None
    for i, v in enumerate(mask.astype(bool).tolist()):
        if v and start is None:
            start = i
        elif not v and start is not None:
            out.append((start, i - 1))
            start = None
    if start is not None:
        out.append((start, len(mask) - 1))
    return out


def main() -> int:
    with zipfile.ZipFile(ZIP) as z:
        member = next(m for m in z.namelist() if m.endswith("/" + NAME))
        raw = z.read(member)
    df = pd.read_csv(io.BytesIO(raw))
    data = df.iloc[:, 0:-1].values.astype(float)
    labels = df["Label"].astype(int).to_numpy()
    tr = int(NAME.split(".")[0].split("_")[-3])
    clf = IForest(slidingWindow=100, n_estimators=200, max_features=1.0, n_jobs=1, random_state=0)
    clf.fit(data[:tr])
    Xtr = Window(window=100).convert(data[:tr])
    mean = Xtr.mean(axis=0)
    std = Xtr.std(axis=0, ddof=0)
    X = Window(window=100).convert(data)
    with np.errstate(divide="ignore", invalid="ignore"):
        X = (X - mean) / std
    X = np.nan_to_num(X)
    score = invert_order(clf.detector_.decision_function(X)).ravel()
    if score.shape[0] < len(data):
        left = math.ceil((clf.slidingWindow - 1) / 2)
        right = (clf.slidingWindow - 1) // 2
        score = np.array([score[0]] * left + list(score) + [score[-1]] * right)
    test_score = score[tr:]
    q = 0.01
    threshold = float(np.quantile(test_score, 1 - q))
    mask = test_score >= threshold
    eps = episodes(mask)
    # Deterministic selection from H59b prereg: 2 FPs + first/last TPs.
    fp = [(a, b) for a, b in eps if not labels[tr + a:tr + b + 1].any()]
    tp = [(a, b) for a, b in eps if labels[tr + a:tr + b + 1].any()]
    chosen = []
    for a, b in fp[:2]:
        chosen.append((a, b, False))
    chosen.append((*tp[0], True))
    chosen.append((*tp[-1], True))
    if len(chosen) != 4:
        raise AssertionError(chosen)
    ids = ["A", "B", "C", "D"]
    packets, hidden = [], []
    for ident, (a, b, inside) in zip(ids, chosen):
        idx = tr + a
        history = data[idx - 12:idx, 0].astype(int).tolist()
        packet = {
            "packet_id": ident,
            "series": "NAB Traffic series 026",
            "candidate_series_index": idx,
            "candidate_value": int(data[idx, 0]),
            "previous_12_values": [int(v) for v in history],
            "monitor": "official IForest top-1% alarm (q=0.01) on this series",
            "question": "Is this a true anomaly worth ESCALATE, or a false alarm to DISMISS?",
        }
        packets.append(packet)
        hidden.append({
            "packet_id": ident, "test_episode_start": a, "test_episode_end": b,
            "series_index": idx, "inside_label": bool(inside),
            "correct_decision": "ESCALATE" if inside else "DISMISS",
        })
    out = {
        "pilot": "H59b-bounded-investigation-pilot",
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "series": NAME,
        "data_sha256": hashlib.sha256(raw).hexdigest(),
        "train_prefix": tr,
        "test_rows": int(len(test_score)),
        "threshold": threshold,
        "q": q,
        "episodes_total": len(eps),
        "episodes_fp": len(fp),
        "episodes_tp": len(tp),
        "packets": packets,
        "selection": "2 FP episodes (290,656) + first and last TP episodes at q=.01; labels used only to construct balanced evaluation",
    }
    (OUT / "pilot-packets.json").write_text(json.dumps(out, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    (OUT / "pilot-hidden-labels.json").write_text(json.dumps({"series": NAME, "items": hidden}, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    # A names-only digest helps auditers map packets to the hidden labels.
    print(json.dumps({"threshold": threshold, "episodes_total": len(eps), "fp": len(fp), "tp": len(tp),
                      "chosen": [{"id": i, **h} for i, h in zip(ids, hidden)]}, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
