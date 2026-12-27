"""Pure H70 trigger, answer-validation, and aggregation logic.

This module deliberately imports neither gym_invmgmt nor any LLM/API code.
Importing it and running tests never creates an environment or a rollout.
"""

from __future__ import annotations

import json
import math
from decimal import Decimal
from typing import Any

SEEDS = [8301, 8302, 8303, 8304, 8305, 8306]
NUM_PERIODS = 30
EVENT_T_MIN = 8
Z_THRESHOLD = 2.0
DEMAND_THRESHOLD = 45.0
SIGMA_FLOOR = 3.0
WATCHDOG_T = 15
N_ORDER_PERIODS = 5
N_LINKS = 11
ORDER_LOW = 0.0
ORDER_HIGH = 3100.0


def ols_pred(y: list[float] | tuple[float, ...]) -> float:
    """OLS extrapolation one point beyond the supplied chronological values."""
    n = len(y)
    if n < 2:
        raise ValueError("OLS needs at least two observations")
    xs = list(range(n))
    mx = sum(xs) / n
    my = sum(float(v) for v in y) / n
    den = sum((x - mx) ** 2 for x in xs)
    if den == 0:
        raise ValueError("OLS slope is undefined")
    slope = sum((x - mx) * (float(y[i]) - my) for i, x in enumerate(xs)) / den
    return my + slope * (n - mx)


def event_scan(D: list[float] | tuple[float, ...]) -> list[dict[str, Any]]:
    """Return all t=8..29 event-channel diagnostics using H70's frozen rule."""
    if len(D) != NUM_PERIODS:
        raise ValueError("H70 demand series must contain exactly 30 periods")
    demand = [float(x) for x in D]
    if not all(math.isfinite(x) for x in demand):
        raise ValueError("H70 demand series must be finite")

    scan: list[dict[str, Any]] = []
    for t in range(EVENT_T_MIN, NUM_PERIODS):
        y = demand[t - 6:t]
        forecast = ols_pred(y)
        residuals = [y[i] - ols_pred(y[:i]) for i in range(2, len(y))]
        m = len(residuals)
        if m != 4:  # Fixed by the six-point input above.
            raise AssertionError("unexpected expanding-residual count")
        sigma = max(
            math.sqrt(sum(e * e for e in residuals) / (m - 1)),
            SIGMA_FLOOR,
        )
        z = (demand[t] - forecast) / sigma
        alarm = bool(z >= Z_THRESHOLD and demand[t] >= DEMAND_THRESHOLD)
        scan.append(
            {
                "t": t,
                "z": z,
                "D": demand[t],
                "pred": forecast,
                "sigma": sigma,
                "alarm": alarm,
            }
        )
    return scan


def derive_trigger(D: list[float] | tuple[float, ...]) -> dict[str, Any]:
    """Combine event alarms with the one-shot silent watchdog."""
    scan = event_scan(D)
    event_alarms = [row["t"] for row in scan if row["alarm"]]
    first_event_alarm = event_alarms[0] if event_alarms else None
    trigger = (
        min(first_event_alarm, WATCHDOG_T)
        if first_event_alarm is not None
        else WATCHDOG_T
    )
    trigger_kind = (
        "event"
        if first_event_alarm is not None and first_event_alarm <= WATCHDOG_T
        else "scheduled"
    )
    return {
        "event_alarms": event_alarms,
        "first_event_alarm": first_event_alarm,
        "trigger": trigger,
        "trigger_kind": trigger_kind,
        "wake_start": trigger + 1,
        "scan": scan,
    }


def _finite_number(value: Any) -> float | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    try:
        number = float(value)
    except (OverflowError, ValueError):
        return None
    return number if math.isfinite(number) else None


def _reject_constant(token: str) -> None:
    raise ValueError("non-finite JSON constant: %s" % token)


def _no_duplicate_keys(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    obj: dict[str, Any] = {}
    for key, value in pairs:
        if key in obj:
            raise ValueError("duplicate JSON key: %s" % key)
        obj[key] = value
    return obj


def parse_orders(text: str) -> tuple[list[list[float]] | None, str]:
    """Strictly parse one returned JSON object; never extract/fix embedded JSON."""
    if not isinstance(text, str):
        return None, "answer is not text"
    stripped = text.strip()
    if not stripped:
        return None, "empty answer"
    try:
        data = json.loads(
            stripped,
            object_pairs_hook=_no_duplicate_keys,
            parse_constant=_reject_constant,
        )
    except (json.JSONDecodeError, ValueError, TypeError) as exc:
        return None, "invalid JSON: %s" % exc
    if not isinstance(data, dict):
        return None, "top level is not a JSON object"
    if set(data.keys()) != {"orders"}:
        return None, "top-level keys must be exactly ['orders']"
    rows = data["orders"]
    if not isinstance(rows, list) or len(rows) != N_ORDER_PERIODS:
        return None, "orders must be a list of exactly 5 rows"

    out: list[list[float]] = []
    for i, row in enumerate(rows):
        if not isinstance(row, list) or len(row) != N_LINKS:
            return None, "row %d must contain exactly 11 numbers" % i
        clean: list[float] = []
        for j, value in enumerate(row):
            number = _finite_number(value)
            if number is None:
                return None, "row %d column %d is not a finite JSON number" % (i, j)
            clean.append(number)
        out.append(clean)
    return out, "ok"


def bounds_summary(orders: list[list[float]]) -> dict[str, Any]:
    flat = [x for row in orders for x in row]
    violations = [x for x in flat if x < ORDER_LOW or x > ORDER_HIGH]
    return {
        "out_of_bounds": len(violations),
        "min": min(flat),
        "max": max(flat),
        "sum_orders": sum(flat),
    }


def q3_audit(entries: dict[str, dict[str, Any]]) -> dict[str, Any]:
    """Describe trigger mechanisms without declaring anomalous-only purity."""
    ordered = [entries[str(seed)] for seed in SEEDS]
    first_times = {
        str(seed): entries[str(seed)].get("first_event_alarm") for seed in SEEDS
    }
    early = [
        seed
        for seed in SEEDS
        if entries[str(seed)].get("first_event_alarm") is not None
        and entries[str(seed)]["first_event_alarm"] < WATCHDOG_T
    ]
    at_watchdog = [
        seed
        for seed in SEEDS
        if entries[str(seed)].get("first_event_alarm") == WATCHDOG_T
    ]
    post_watchdog = [
        seed
        for seed in SEEDS
        if entries[str(seed)].get("first_event_alarm") is not None
        and entries[str(seed)]["first_event_alarm"] > WATCHDOG_T
    ]
    return {
        "trigger_kind_counts": {
            "event": sum(1 for e in ordered if e.get("trigger_kind") == "event"),
            "scheduled": sum(
                1 for e in ordered if e.get("trigger_kind") == "scheduled"
            ),
        },
        "first_event_alarm_by_seed": first_times,
        "early_event_seed_t_lt_15": early,
        "has_early_event_t_lt_15": bool(early),
        "event_at_t_15_seeds": at_watchdog,
        "first_event_only_after_t_15_seeds": post_watchdog,
        "all_event_alarm_count": sum(
            len(e.get("event_alarms") or []) for e in ordered
        ),
        "note": (
            "Mechanism audit only. H70 is hybrid and is not anomaly-only: "
            "the silent watchdog wakes every seed without an event by t=15. "
            "A good Q2 does not make this a purity pass."
        ),
    }


def summarize_h70(entries: dict[str, dict[str, Any]]) -> dict[str, Any]:
    """Compute Q1/Q2 from six entries and attach the descriptive Q3 audit."""
    ordered = [entries[str(seed)] for seed in SEEDS]
    valid = [
        e
        for e in ordered
        if e.get("profit") is not None
        and e.get("q1") is True
        and e.get("fallback") is False
    ]
    # Decimal(str(...)) makes the inclusive +1.0% boundary stable for finite
    # JSON-like decimals (e.g. four +1.5% and two ties must equal +1.0%).
    gains = [
        Decimal(100)
        * (
            Decimal(str(float(e["profit"])))
            / Decimal(str(float(e["Bstar"])))
            - Decimal(1)
        )
        for e in valid
    ]
    beat = sum(
        1 for e in valid if float(e["profit"]) > float(e["Bstar"])
    )
    mean_gain = sum(gains, Decimal(0)) / Decimal(len(gains)) if gains else None
    if gains:
        sorted_gains = sorted(gains)
        mid = len(sorted_gains) // 2
        if len(sorted_gains) % 2:
            median_gain = sorted_gains[mid]
        else:
            median_gain = (sorted_gains[mid - 1] + sorted_gains[mid]) / Decimal(2)
    else:
        median_gain = None

    q1_pass = len(ordered) == len(SEEDS) and all(
        e.get("q1") is True and e.get("fallback") is False for e in ordered
    )
    q2_pass = bool(
        len(ordered) == len(SEEDS)
        and len(valid) == len(SEEDS)
        and beat >= 4
        and mean_gain is not None
        and mean_gain >= Decimal("1.0")
    )
    return {
        "n_valid": len(valid),
        "n_beat": beat,
        "n_seeds": len(ordered),
        "mean_gain_pct": (
            round(float(mean_gain), 3) if mean_gain is not None else None
        ),
        "median_gain_pct": (
            round(float(median_gain), 3) if median_gain is not None else None
        ),
        "Q1_pass": q1_pass,
        "Q2_pass": q2_pass,
        "Q3_audit": q3_audit(entries),
        "C1": "not measured here; root parent rel_metrics and cost_h70.json",
    }
