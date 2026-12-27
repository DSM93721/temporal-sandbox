#!/usr/bin/env python
"""H61: compare three official TSB-AD cheap monitors under a prefix-fit split.

All three use only the official `tr_` prefix for fitting.  Window sizes are
also selected from the training prefix only (not from test data).  The tests
use the same top-q alarm-budget evaluation as H59 phase 1.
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

from TSB_AD.HP_list import Optimal_Uni_algo_HP_dict
from TSB_AD.models.IForest import IForest
from TSB_AD.models.KMeansAD import KMeansAD
from TSB_AD.models.PCA import PCA
from TSB_AD.models.feature import Window
from TSB_AD.utils.slidingWindows import find_length_rank
from TSB_AD.utils.utility import invert_order


HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
ZIP = ROOT / "data" / "external" / "TSB-AD-U.zip"
EVA = ROOT / "data" / "external" / "official_splits" / "TSB-AD-U-Eva.csv"
OUT = HERE / "out"
QS = [0.001, 0.005, 0.01]


def events(labels: np.ndarray) -> list[dict]:
    out, start = [], None
    for i, y in enumerate(labels.astype(int).tolist()):
        if y and start is None:
            start = i
        elif not y and start is not None:
            out.append({"start": start, "end": i - 1, "length": i - start})
            start = None
    if start is not None:
        out.append({"start": start, "end": len(labels) - 1, "length": len(labels) - start})
    return out


def episodes(mask: np.ndarray) -> list[dict]:
    out, start = [], None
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
    inv = json.loads((OUT / "nab-inventory.json").read_text(encoding="utf-8"))["series"]
    selected = [r for r in inv if r["in_official_eva"] and r["positive_train"] == 0
                and r["nonnegative"] and r["integer_frac"] >= 0.9 and r["max"] < 1e6]
    selected.sort(key=lambda r: r["file"])
    return selected


def _normalize_windows(data: np.ndarray, tr: int, window: int):
    Xtr = Window(window=window).convert(data[:tr])
    mean, std = Xtr.mean(axis=0), Xtr.std(axis=0, ddof=0)
    X = Window(window=window).convert(data)
    with np.errstate(divide="ignore", invalid="ignore"):
        X = (X - mean) / std
    return np.nan_to_num(X), np.asarray(mean), np.asarray(std)


def _pad_like(raw: np.ndarray, window: int, n: int) -> np.ndarray:
    if raw.shape[0] < n:
        left = math.ceil((window - 1) / 2)
        right = (window - 1) // 2
        raw = np.array([raw[0]] * left + list(raw) + [raw[-1]] * right)
    if raw.shape[0] != n:
        raise AssertionError(f"score length {raw.shape[0]} != {n}")
    return raw


def score_candidate(name: str, data: np.ndarray, tr: int) -> tuple[np.ndarray, dict]:
    if name == "Sub_IForest":
        hp = Optimal_Uni_algo_HP_dict["Sub_IForest"]
        window = int(find_length_rank(data[:tr], rank=int(hp["periodicity"])))
        clf = IForest(slidingWindow=window, n_estimators=int(hp["n_estimators"]),
                      max_features=1.0, n_jobs=1, random_state=0)
        clf.fit(data[:tr])
        X, _, _ = _normalize_windows(data, tr, window)
        raw = invert_order(clf.detector_.decision_function(X)).ravel()
        raw = _pad_like(raw, window, len(data))
        return raw, {"window": window, "official_hp": hp, "window_from": "train prefix"}
    if name == "Sub_PCA":
        hp = Optimal_Uni_algo_HP_dict["Sub_PCA"]
        window = int(find_length_rank(data[:tr], rank=int(hp["periodicity"])))
        clf = PCA(slidingWindow=window, n_components=hp.get("n_components"), random_state=0)
        clf.fit(data[:tr])
        raw = np.asarray(clf.decision_function(data)).ravel()
        raw = _pad_like(raw, window, len(data))
        return raw, {"window": window, "official_hp": hp, "window_from": "train prefix"}
    if name == "KMeansAD_U":
        hp = Optimal_Uni_algo_HP_dict["KMeansAD_U"]
        window = int(find_length_rank(data[:tr], rank=int(hp["periodicity"])))
        clf = KMeansAD(k=int(hp["n_clusters"]), window_size=window, stride=1)
        clf.fit(data[:tr])
        raw = np.asarray(clf.predict(data)).ravel()
        raw = _pad_like(raw, window, len(data))
        return raw, {"window": window, "official_hp": hp, "window_from": "train prefix"}
    raise ValueError(name)


def main() -> int:
    started = time.perf_counter()
    selected = load_selected()
    eva = {x.strip() for x in EVA.read_text(encoding="utf-8-sig").splitlines() if x.strip()}
    out = {
        "pilot": "H61-phase2-official-monitor-compare",
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "selection": {"n_series": len(selected), "files": [r["file"] for r in selected]},
        "candidates": ["Sub_IForest", "Sub_PCA", "KMeansAD_U"],
        "qs": QS, "series": {}, "pooled": {}, "timing": {},
    }
    with zipfile.ZipFile(ZIP) as z:
        names = {m.split("/")[-1]: m for m in z.namelist() if m.endswith(".csv")}
        for row in selected:
            name = row["file"]
            if name not in eva:
                raise AssertionError(name)
            raw_bytes = z.read(names[name])
            df = pd.read_csv(io.BytesIO(raw_bytes))
            data = df.iloc[:, 0:-1].values.astype(float)
            labels = df["Label"].astype(int).to_numpy()
            tr = int(name.split(".")[0].split("_")[-3])
            assert int(labels[:tr].sum()) == 0
            ser = {"file": name, "sha256": hashlib.sha256(raw_bytes).hexdigest(),
                   "train": tr, "test": int(len(data) - tr),
                   "events_test": events(labels[tr:]), "candidates": {}}
            for cand in out["candidates"]:
                t0 = time.perf_counter()
                try:
                    scores, diag = score_candidate(cand, data, tr)
                    ts, ls = scores[tr:], labels[tr:]
                    ev = events(ls)
                    curves = []
                    for q in QS:
                        thr = float(np.quantile(ts, 1 - q))
                        alarm = ts >= thr
                        eps = episodes(alarm)
                        hit = alarm & (ls == 1)
                        out_pts = alarm & (ls == 0)
                        covered = [bool(hit[e["start"]:e["end"] + 1].any()) for e in ev]
                        curves.append({
                            "q": q, "threshold": thr, "alarm_points": int(alarm.sum()),
                            "episodes": len(eps),
                            "events_detected": int(sum(covered)),
                            "events_total": len(ev),
                            "outside_alarm_points": int(out_pts.sum()),
                            "outside_points_total": int((ls == 0).sum()),
                            "outside_alarm_rate": float(out_pts.sum() / (ls == 0).sum()) if (ls == 0).sum() else None,
                            "point_precision": float(hit.sum() / alarm.sum()) if alarm.sum() else None,
                        })
                    ser["candidates"][cand] = {"ok": True, "diag": diag,
                                               "elapsed_s": time.perf_counter() - t0,
                                               "curves": curves}
                except Exception as e:
                    ser["candidates"][cand] = {"ok": False, "error": f"{type(e).__name__}: {e}",
                                               "elapsed_s": time.perf_counter() - t0}
            out["series"][name] = ser
            print(name, {c: (ser["candidates"][c]["ok"], ser["candidates"][c].get("diag", {}).get("window"),
                            [(x["q"], x["events_detected"], x["alarm_points"], x["episodes"], round(x["outside_alarm_rate"], 4))
                             for x in ser["candidates"][c].get("curves", [])]) for c in out["candidates"]})
    for cand in out["candidates"]:
        for q in QS:
            per = []
            evd = evn = alarms = eps = outpts = outtot = tp = 0
            for name in [r["file"] for r in selected]:
                c = out["series"][name]["candidates"][cand]
                if not c["ok"]:
                    continue
                x = next(y for y in c["curves"] if y["q"] == q)
                evd += x["events_detected"]; evn += x["events_total"]
                alarms += x["alarm_points"]; eps += x["episodes"]
                outpts += x["outside_alarm_points"]; outtot += x["outside_points_total"]
                tp += int(round((x["point_precision"] or 0) * x["alarm_points"]))
                per.append({"file": name, "events_detected": x["events_detected"],
                            "outside_alarm_rate": x["outside_alarm_rate"],
                            "alarm_points": x["alarm_points"], "episodes": x["episodes"]})
            out["pooled"].setdefault(cand, {})[str(q)] = {
                "q": q, "events_detected": evd, "events_total": evn,
                "event_recall": evd / evn if evn else None,
                "alarm_points": alarms, "episodes": eps,
                "outside_alarm_points": outpts, "outside_points_total": outtot,
                "outside_alarm_rate": outpts / outtot if outtot else None,
                "point_precision": tp / alarms if alarms else None,
                "per_series": per,
            }
            p = out["pooled"][cand][str(q)]
            print("POOLED", cand, q, {k: p[k] for k in ["events_detected", "events_total", "event_recall",
                                                       "alarm_points", "episodes", "outside_alarm_rate", "point_precision"]})
    out["timing"] = {"elapsed_s": time.perf_counter() - started, "budget_s": 600}
    path = OUT / "phase2.json"
    path.write_text(json.dumps(out, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(json.dumps({"evidence": str(path.relative_to(ROOT)), "elapsed_s": out["timing"]["elapsed_s"]}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
