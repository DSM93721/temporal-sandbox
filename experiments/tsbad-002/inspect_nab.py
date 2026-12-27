#!/usr/bin/env python
"""H59 step 0: inventory the 28 NAB-derived TSB-AD-U series.

Reads the official zip without extracting/running anything from it.  Reports
size, train prefix, label prevalence and contiguous event ranges so we can
choose a pre-registered pilot subset without peeking at detector outcomes.
"""

from __future__ import annotations

import io
import json
import zipfile
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
ZIP = ROOT / "data" / "external" / "TSB-AD-U.zip"
EVA = ROOT / "data" / "external" / "official_splits" / "TSB-AD-U-Eva.csv"


def events(labels: np.ndarray) -> list[dict]:
    out = []
    start = None
    for i, y in enumerate(labels):
        if y and start is None:
            start = i
        elif not y and start is not None:
            out.append({"start": start, "end": i - 1, "len": i - start})
            start = None
    if start is not None:
        out.append({"start": start, "end": len(labels) - 1, "len": len(labels) - start})
    return out


def main() -> int:
    eval_names = {x.strip() for x in EVA.read_text(encoding="utf-8-sig").splitlines() if x.strip()}
    rows = []
    with zipfile.ZipFile(ZIP) as z:
        for name in sorted(z.namelist()):
            if "NAB" not in name or not name.endswith(".csv"):
                continue
            base = name.split("/")[-1]
            df = pd.read_csv(io.BytesIO(z.read(name)))
            d = df.iloc[:, 0:-1].values.astype(float)
            y = df["Label"].astype(int).to_numpy()
            tr = int(base.split(".")[0].split("_")[-3])
            vals = d[:, 0]
            ev = events(y)
            test_ev = events(y[tr:])
            rows.append({
                "file": base,
                "in_official_eva": base in eval_names,
                "n": int(len(y)),
                "train": tr,
                "test": int(len(y) - tr),
                "positive": int(y.sum()),
                "positive_train": int(y[:tr].sum()),
                "positive_test": int(y[tr:].sum()),
                "events_all": ev,
                "events_test": test_ev,
                "min": float(vals.min()),
                "max": float(vals.max()),
                "nonnegative": bool((vals >= 0).all()),
                "integer_frac": float(np.mean(np.isclose(vals, np.round(vals)))),
            })
    out = {"n_series": len(rows), "series": rows}
    p = HERE / "out" / "nab-inventory.json"
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(out, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(json.dumps({"n_series": len(rows), "in_eva": sum(r["in_official_eva"] for r in rows)}, ensure_ascii=False))
    for r in rows:
        print(f"{r['file']} n={r['n']} tr={r['train']} te={r['test']} posT={r['positive_test']} "
              f"evT={len(r['events_test'])} posTr={r['positive_train']} int={r['integer_frac']:.3f} "
              f"max={r['max']:.0f} inEva={r['in_official_eva']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
