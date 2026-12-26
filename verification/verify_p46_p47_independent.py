#!/usr/bin/env python
"""Independent verifier for P45/P46/P47. Reads CSV and raw evidence; writes nothing."""
import csv
import hashlib
import json
import math
import time
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
PROJ = ROOT / "research-temporal-sandbox"
DATA = PROJ / "data" / "nyc_taxi_NAB.csv"
EVD = PROJ / "prototype" / "stat-sentinel-four-hmm" / "evidence"


def read_csv(path):
    raw = path.read_bytes()
    text = raw.decode("utf-8")
    rows = list(csv.reader(text.splitlines()))
    return raw, rows


def bucket(ts):
    # Timestamps are naive half-hour stamps; direct parsing avoids timezone dependence.
    date, clock = ts.split(" ")
    hh, mm, ss = map(int, clock.split(":"))
    y, mo, d = map(int, date.split("-"))
    # Proleptic Gregorian weekday; 0=Monday, matching JS getUTCDay shifted to Monday.
    import datetime
    wd = datetime.date(y, mo, d).weekday()
    return wd * 48 + hh * 2 + mm // 30


def acf1(z):
    z = np.asarray(z, dtype=float)
    zm = z.mean()
    dz = z - zm
    return float(np.sum(dz[:-1] * dz[1:]) / np.sum(dz * dz))


def summarize_ll(y, mu, r):
    # Independent log-gamma implementation via Python math.lgamma.
    yl = [math.lgamma(v + r) - math.lgamma(r) - math.lgamma(v + 1) for v in y]
    return np.asarray(yl) + r * np.log(r / (r + mu)) + y * np.log(mu / (r + mu))


def nb_ll_vec(y, mu, r, gamma_const):
    return gamma_const + r * np.log(r / (r + mu)) + y * np.log(mu / (r + mu))


def gamma_const(y, r):
    uy, inv = np.unique(y, return_inverse=True)
    vals = np.asarray([math.lgamma(v + r) - math.lgamma(r) - math.lgamma(v + 1) for v in uy])
    return vals[inv]


def main():
    started = time.perf_counter()
    raw, table = read_csv(DATA)
    header, body = table[0], table[1:]
    ts = [row[0] for row in body]
    y = np.asarray([int(row[1]) for row in body], dtype=float)
    assert all(float(v).is_integer() for v in y)
    import datetime
    stamps = [datetime.datetime.strptime(s, "%Y-%m-%d %H:%M:%S") for s in ts]
    deltas = [(b - a).total_seconds() for a, b in zip(stamps, stamps[1:])]
    b = np.asarray([bucket(s) for s in ts], dtype=int)
    ntrain = 7224
    ytr, yte = y[:ntrain], y[ntrain:]
    btr, bte = b[:ntrain], b[ntrain:]
    counts = np.bincount(btr, minlength=336)
    sums = np.bincount(btr, minlength=336, weights=ytr)
    muB = sums / counts
    out = {
        "data": {
            "sha256": hashlib.sha256(raw).hexdigest(),
            "bytes": len(raw),
            "header": header,
            "data_rows": len(body),
            "train_rows": len(ytr),
            "test_rows": len(yte),
            "train_end": ts[ntrain - 1],
            "test_start": ts[ntrain],
            "test_end": ts[-1],
            "rows_int_and_finite": bool(np.isfinite(y).all() and np.all(y == np.floor(y))),
            "timestamp_monotonic_30min": bool(all(v == 1800 for v in deltas)),
            "delta_seconds_range": [min(deltas), max(deltas)],
            "buckets_present": int((counts > 0).sum()),
            "bucket_count_range": [int(counts.min()), int(counts.max())],
        }
    }

    # P45 independent baseline MLE and holdout evaluation.
    grid = np.exp(np.log(0.05) + (np.log(1000) - np.log(0.05)) * np.arange(1200) / 1199)
    best = (-math.inf, None)
    g_by_r = {}
    for r in grid:
        gc = gamma_const(ytr, r)
        mu = muB[btr]
        ll = float(nb_ll_vec(ytr, mu, r, gc).sum())
        g_by_r[r] = ll
        if ll > best[0]:
            best = (ll, r)
    i = int(np.argmin(np.abs(grid - best[1])))
    lo, hi = grid[max(0, i - 1)], grid[min(1199, i + 1)]
    def trainll(r):
        return float(nb_ll_vec(ytr, muB[btr], r, gamma_const(ytr, r)).sum())
    for _ in range(60):
        m1, m2 = lo + (hi - lo) / 3, hi - (hi - lo) / 3
        if trainll(m1) < trainll(m2):
            lo = m1
        else:
            hi = m2
    r45 = (lo + hi) / 2
    ll45tr = np.asarray(summarize_ll(ytr, muB[btr], r45))
    mu45 = muB[bte]
    ll45 = np.asarray(summarize_ll(yte, mu45, r45))
    var45 = mu45 + mu45 * mu45 / r45
    z45 = (yte - mu45) / np.sqrt(var45)
    cover45 = float(np.mean(np.abs(z45) <= 1.645))
    acf45 = acf1(z45)
    e45 = json.loads((EVD / "p45-taxi-nb-evidence.json").read_text())
    out["p45"] = {
        "mle_r": r45,
        "train_ll": float(ll45tr.sum()),
        "train_avg_ll": float(ll45tr.mean()),
        "test_mean_ll": float(ll45.mean()),
        "coverage": cover45,
        "cover_count": int(np.sum(np.abs(z45) <= 1.645)),
        "z_mean": float(z45.mean()),
        "acf1": acf45,
        "max_abs_diff_evidence_arrays": {
            "nbLL": float(np.max(np.abs(ll45 - np.asarray(e45["perWindow"]["nbLL"])))),
            "means": float(np.max(np.abs(mu45 - np.asarray(e45["perWindow"]["means"])))),
            "z": float(np.max(np.abs(z45 - np.asarray(e45["perWindow"]["standardizedResiduals"])))),
        },
        "evidence_claimed": [
            e45["model"]["dispersionR"],
            e45["comparison"]["p45NbMeanLogLik"],
            e45["diagnostics"]["normalApprox90Coverage"],
            e45["diagnostics"]["residualLag1Acf"],
        ],
    }

    # P46 exact independent grid over preregistered values.
    C = 100
    eTrain = np.log((ytr + C) / (muB[btr] + C))
    ts = np.arange(336, ntrain)
    y46 = ytr[336:]
    b46 = btr[336:]
    ep = eTrain[335:ntrain - 1]
    mus46 = muB[b46]
    phis = np.r_[np.arange(50, 96) / 100, [0.96, 0.97, 0.98]]
    betas = np.array([-0.05, -0.025, 0, 0.025, 0.05])
    rs46 = np.array([20, 30, 45, 65, 90, 120, 160, 220, 300, 420, 600, 850, 1200, 1700, 2400])
    gc46 = {r: gamma_const(y46, r) for r in rs46}
    cand = []
    for beta in betas:
        for phi in phis:
            f = beta + phi * ep
            for r in rs46:
                mu = mus46 * np.exp(f)
                ll = float(nb_ll_vec(y46, mu, r, gc46[r]).sum())
                cand.append((ll, beta, phi, r))
    cand.sort(reverse=True, key=lambda v: v[0])
    best46 = cand[0]
    beta46, phi46, r46 = best46[1:]
    # Whole-training likelihood, t=1..7223.
    f46all = beta46 + phi46 * eTrain[:-1]
    mu46tr = muB[btr[1:]] * np.exp(f46all)
    ll46tr_t1 = float(np.asarray(summarize_ll(ytr[1:], mu46tr, r46)).sum())
    # Holdout one-step conditional means.
    mu46 = np.empty(len(yte))
    for t in range(len(yte)):
        prev_y = ytr[-1] if t == 0 else yte[t - 1]
        prev_b = btr[-1] if t == 0 else bte[t - 1]
        epv = math.log((prev_y + C) / (muB[prev_b] + C))
        mu46[t] = muB[bte[t]] * math.exp(beta46 + phi46 * epv)
    ll46 = np.asarray(summarize_ll(yte, mu46, r46))
    z46 = (yte - mu46) / np.sqrt(mu46 + mu46 * mu46 / r46)
    cover46 = float(np.mean(np.abs(z46) <= 1.645))
    acf46 = acf1(z46)
    e46 = json.loads((EVD / "p46-taxi-dynamic-nb-evidence.json").read_text())
    out["p46"] = {
        "grid_size": len(cand),
        "top5": [{"ll": v[0], "beta": v[1], "phi": v[2], "r": v[3]} for v in cand[:5]],
        "best": {"ll": best46[0], "beta": beta46, "phi": phi46, "r": r46},
        "train_total_ll_t1": ll46tr_t1,
        "train_avg_ll_t1": ll46tr_t1 / (ntrain - 1),
        "test_mean_ll": float(ll46.mean()),
        "coverage": cover46,
        "cover_count": int(np.sum(np.abs(z46) <= 1.645)),
        "z_mean": float(z46.mean()),
        "acf1": acf46,
        "decision": {
            "threshold_ll": float(e45["comparison"]["p45NbMeanLogLik"] + 1),
            "threshold_acf": float(0.5 * e45["diagnostics"]["residualLag1Acf"]),
            "q1": bool(np.isfinite(ll46).all() and r46 > 0 and counts.min() > 0),
            "q2": bool(ll46.mean() >= e45["comparison"]["p45NbMeanLogLik"] + 1),
            "q3": bool(0.85 <= cover46 <= 0.95),
            "q4": bool(acf46 <= 0.5 * e45["diagnostics"]["residualLag1Acf"]),
        },
        "max_abs_diff_evidence_arrays": {
            "logLik": float(np.max(np.abs(ll46 - np.asarray(e46["perWindow"]["logLik"])))),
            "predictedMean": float(np.max(np.abs(mu46 - np.asarray(e46["perWindow"]["predictedMean"])))),
            "z": float(np.max(np.abs(z46 - np.asarray(e46["perWindow"]["z"])))),
        },
        "claimed": {
            "best": e46["model"]["fitted"],
            "train_total": e46["model"]["trainTotalLogLik"],
            "mean_ll": e46["comparison"]["p46MeanLogLik"],
            "coverage": e46["diagnostics"]["coverage90"],
            "acf": e46["diagnostics"]["residualLag1Acf"],
            "decision": e46["decision"],
        },
    }

    # P47 exact independent coordinate ascent.
    eTrain47 = np.log((ytr + C) / (muB[btr] + C))
    eTest47 = np.log((yte + C) / (muB[bte] + C))
    eAll = np.r_[eTrain47, eTest47]
    lags = [1, 2, 48, 336]
    rs47 = np.array([30, 45, 65, 90, 120, 160, 220, 300, 420, 600, 850, 1200, 1700, 2400])
    yy47 = ytr[336:]
    bb47 = btr[336:]
    mub47 = muB[bb47]
    gc47 = {r: float(gamma_const(yy47, r).sum()) for r in rs47}
    tpos = np.arange(336, ntrain)
    lagvals = [eTrain47[tpos - l] for l in lags]
    def condll47(bet, r):
        z = sum(bet[k] * lagvals[k] for k in range(4))
        mu = mub47 * np.exp(z)
        return gc47[r] + float(np.sum(r * math.log(r) - r * np.log(r + mu)
                                      + yy47 * np.log(mu / (r + mu))))
    fitted47 = []
    for r in rs47:
        bet = np.array([0.5, 0.0, 0.0, 0.0])
        for _ in range(5):
            for k in range(4):
                lo, hi = -0.5, 1.0
                for _ in range(20):
                    a = lo + (hi - lo) / 3
                    b2 = hi - (hi - lo) / 3
                    ba, bb = bet.copy(), bet.copy()
                    ba[k], bb[k] = a, b2
                    if condll47(ba, r) < condll47(bb, r):
                        lo = a
                    else:
                        hi = b2
                bet[k] = (lo + hi) / 2
        fitted47.append((condll47(bet, r), r, bet.copy()))
    fitted47.sort(reverse=True, key=lambda v: v[0])
    ll47train, r47, b47 = fitted47[0]
    # Extra refinement (diagnostic only): longer coordinate ascent starting at fitted point.
    betref = b47.copy()
    for _ in range(15):
        for k in range(4):
            lo, hi = -0.5, 1.0
            for _ in range(40):
                a = lo + (hi - lo) / 3
                bb = hi - (hi - lo) / 3
                ba, bc = betref.copy(), betref.copy()
                ba[k], bc[k] = a, bb
                if condll47(ba, r47) < condll47(bc, r47):
                    lo = a
                else:
                    hi = bb
            betref[k] = (lo + hi) / 2
    llref = condll47(betref, r47)

    def mu47at(global_t):
        z = 0.0
        for k, lag in enumerate(lags):
            z += b47[k] * eAll[global_t - lag]
        return muB[b[global_t]] * math.exp(z)

    W = 168
    v0 = lambda mu: mu + mu * mu / r47
    rolling = []
    for t in range(ntrain - W, ntrain):
        mu = mu47at(t)
        rolling.append((ytr[t] - mu) / math.sqrt(v0(mu)))
    rolling_base = list(rolling)
    res = {}
    for name in ("code_calibrated_feedback", "prereg_literal_base_z_feedback"):
        rl = rolling if name == "code_calibrated_feedback" else rolling_base
        llv = np.empty(len(yte))
        zv = np.empty(len(yte))
        rtv = np.empty(len(yte))
        scv = np.empty(len(yte))
        for t in range(len(yte)):
            q = sorted(abs(v) for v in rl)[min(W - 1, math.floor(0.9 * W))]
            sc = min(2.0, max(1.0, q / 1.645))
            mu = mu47at(ntrain + t)
            vt = v0(mu) * sc * sc
            rt = mu * mu / (vt - mu) if vt > mu else 1e6
            rt = min(1e6, max(20.0, rt))
            llv[t] = summarize_ll([yte[t]], np.asarray([mu]), rt)[0]
            zv[t] = (yte[t] - mu) / math.sqrt(mu + mu * mu / rt)
            rtv[t], scv[t] = rt, sc
            rl.append(zv[t] if name == "code_calibrated_feedback" else (yte[t] - mu) / math.sqrt(v0(mu)))
            if len(rl) > W:
                rl.pop(0)
        cv = float(np.mean(np.abs(zv) <= 1.645))
        av = acf1(zv)
        res[name] = {
            "mean_ll": float(llv.mean()),
            "coverage": cv,
            "cover_count": int(np.sum(np.abs(zv) <= 1.645)),
            "z_mean": float(zv.mean()),
            "acf1": av,
            "scale_mean": float(scv.mean()),
            "scale_range": [float(scv.min()), float(scv.max())],
            "r_range": [float(rtv.min()), float(rtv.max())],
            "r_mean": float(rtv.mean()),
            "decision": {
                "q1": bool(np.isfinite(llv).all() and r47 > 0 and counts.min() > 0),
                "q2": bool(llv.mean() >= e45["comparison"]["p45NbMeanLogLik"] + 1),
                "q3": bool(0.85 <= cv <= 0.95),
                "q4": bool(av <= 0.5 * e45["diagnostics"]["residualLag1Acf"]),
            },
        }
        if name == "code_calibrated_feedback":
            z47, ll47, rt47, sc47 = zv, llv, rtv, scv
    e47 = json.loads((EVD / "p47-taxi-seasonal-ar-online-evidence.json").read_text())
    out["p47"] = {
        "training_grid_size": len(rs47),
        "grid_results": [{"ll": v[0], "r0": v[1], "betas": v[2].tolist()} for v in fitted47],
        "best": {"ll": ll47train, "r0": r47, "betas": b47.tolist()},
        "refined_at_selected_r": {"ll": llref, "betas": betref.tolist(), "ll_gain": llref - ll47train},
        "variants": res,
        "max_abs_diff_evidence_arrays": {
            "logLik": float(np.max(np.abs(ll47 - np.asarray(e47["perWindow"]["logLik"])))),
            "predictedMean": float(np.max(np.abs(
                np.asarray([mu47at(ntrain + t) for t in range(len(yte))])
                - np.asarray(e47["perWindow"]["predictedMean"])
            ))),
            "z": float(np.max(np.abs(z47 - np.asarray(e47["perWindow"]["z"])))),
            "r": float(np.max(np.abs(rt47 - np.asarray(e47["perWindow"]["r"])))),
            "scale": float(np.max(np.abs(sc47 - np.asarray(e47["perWindow"]["scale"])))),
        },
        "claimed": {
            "fitted": e47["model"]["fitted"],
            "mean_ll": e47["comparison"]["p47MeanLogLik"],
            "coverage": e47["diagnostics"]["coverage90"],
            "acf": e47["diagnostics"]["residualLag1Acf"],
            "decision": e47["decision"],
        },
    }
    out["elapsed_sec_independent"] = time.perf_counter() - started
    def json_default(v):
        if isinstance(v, np.generic):
            return v.item()
        raise TypeError(type(v).__name__)

    print(json.dumps(out, indent=2, ensure_ascii=False, default=json_default))


if __name__ == "__main__":
    main()
