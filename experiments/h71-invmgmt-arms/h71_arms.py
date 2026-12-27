"""H71 arm logic: pure trigger, shared-state, strict answer validation, scoring.

No gym_invmgmt or LLM imports here. Importing this module and running the
offline tests never creates an environment, calls reset(), or invokes a
reader/LLM. Constants are frozen by PREREG.md before the coordinator blind run.
"""

from __future__ import annotations

import json
import math
from decimal import Decimal
from typing import Any

# Frozen reservation: fresh blind seeds (seed_audit.json must be clean first).
SEEDS = [8401, 8402, 8403, 8404, 8405, 8406]
NUM_PERIODS = 30
EVENT_T_MIN = 8
EVENT_T_MAX = 29            # event scan / recording window (t=8..29)
ACTIONABLE_T_MAX = 24       # first_actionable window is t=8..24
Z_THRESHOLD = 2.0           # inclusive
DEMAND_THRESHOLD = 45.0     # inclusive
SIGMA_FLOOR = 3.0
WATCHDOG_T = 15
BLOCK_LEN = 5
N_ORDER_PERIODS = 5
N_LINKS = 11
ORDER_LOW = 0.0
ORDER_HIGH = 3100.0
ARMS = ("scheduled_only", "event_only", "hybrid")
ARM_MIN_BEATS = 4
ARM_MIN_MEAN_GAIN_PCT = Decimal("1.0")
Q3_MIN_EARLY_SEEDS = 2
Q3_POSITIVE_LABEL = "event 通道有正增量信号"
Q3_NOT_SUPPORTED = "not_supported_or_insufficient"


# ---------------------------------------------------------------------------
# Trigger logic (H70 frozen event rule, copied verbatim in behavior from
# h70-invmgmt-hybrid-blind/hybrid_h70.py: OLS one-step forecast on the prior
# six periods, four expanding residuals with m-1 denominator, sigma floor 3,
# alarm iff z >= 2.0 and D >= 45.0, no mean-ratio filter).
# ---------------------------------------------------------------------------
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


def alarm_condition(z: float, D: float) -> bool:
    """Inclusive boundaries z>=2.0 and D>=45.0; deliberately no ratio filter."""
    return bool(z >= Z_THRESHOLD and D >= DEMAND_THRESHOLD)


def event_scan(D: list[float] | tuple[float, ...]) -> list[dict[str, Any]]:
    """Return all t=8..29 event-channel rows (recording window)."""
    if len(D) != NUM_PERIODS:
        raise ValueError("H71 demand series must contain exactly 30 periods")
    demand = [float(x) for x in D]
    if not all(math.isfinite(x) for x in demand):
        raise ValueError("H71 demand series must be finite")

    scan: list[dict[str, Any]] = []
    for t in range(EVENT_T_MIN, EVENT_T_MAX + 1):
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
        alarm = alarm_condition(z, demand[t])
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


def state_key(seed: int, wake_start: int) -> str:
    return "%d_%d" % (seed, wake_start)


def answer_stem(seed: int, wake_start: int) -> str:
    return "seed%d_s%d" % (seed, wake_start)


def prompt_relpath(seed: int, wake_start: int) -> str:
    return "prompts/%s.txt" % answer_stem(seed, wake_start)


def answer_relpath(seed: int, wake_start: int) -> str:
    return "answers/%s.txt" % answer_stem(seed, wake_start)


def state_relpath(seed: int, wake_start: int) -> str:
    return "states/%s.json" % answer_stem(seed, wake_start)


def _no_wake(arm: str, seed: int) -> dict[str, Any]:
    return {
        "arm": arm,
        "seed": seed,
        "trigger": None,
        "trigger_kind": "none",
        "wake_start": None,
        "state_key": None,
    }


def _triggered(arm: str, seed: int, kind: str, trigger_t: int) -> dict[str, Any]:
    if type(trigger_t) is not int or not (EVENT_T_MIN <= trigger_t <= ACTIONABLE_T_MAX):
        raise ValueError("trigger must be an actionable int t in 8..24")
    s = trigger_t + 1
    return {
        "arm": arm,
        "seed": seed,
        "trigger": trigger_t,
        "trigger_kind": kind,
        "wake_start": s,
        "state_key": state_key(seed, s),
    }


def arm_plan(seed: int, first_actionable: int | None) -> dict[str, dict[str, Any]]:
    """Map the earliest actionable event to the three frozen arm schedules."""
    if first_actionable is not None and (
        type(first_actionable) is not int
        or first_actionable < EVENT_T_MIN
        or first_actionable > ACTIONABLE_T_MAX
    ):
        raise ValueError("first_actionable must be None or an int in 8..24")
    out: dict[str, dict[str, Any]] = {
        "scheduled_only": _triggered("scheduled_only", seed, "scheduled", WATCHDOG_T),
    }
    if first_actionable is None:
        out["event_only"] = _no_wake("event_only", seed)
    else:
        out["event_only"] = _triggered("event_only", seed, "event", first_actionable)
    if first_actionable is not None and first_actionable <= WATCHDOG_T:
        out["hybrid"] = _triggered("hybrid", seed, "event", first_actionable)
    else:
        out["hybrid"] = _triggered("hybrid", seed, "scheduled", WATCHDOG_T)
    return out


def derive_arms(scan: list[dict[str, Any]], seed: int) -> dict[str, Any]:
    """Derive all three arm plans from one t=8..29 event scan."""
    times = [r.get("t") for r in scan]
    if times != list(range(EVENT_T_MIN, EVENT_T_MAX + 1)):
        raise ValueError("scan must cover t=8..29 exactly once in order")
    all_events = [int(r["t"]) for r in scan if bool(r["alarm"])]
    actionable = [t for t in all_events if t <= ACTIONABLE_T_MAX]
    first_actionable = actionable[0] if actionable else None
    first_event = all_events[0] if all_events else None
    return {
        "seed": seed,
        "all_events": all_events,
        "actionable_events": actionable,
        "first_event_alarm": first_event,
        "first_actionable": first_actionable,
        "early_event": bool(first_actionable is not None and first_actionable < WATCHDOG_T),
        "arms": arm_plan(seed, first_actionable),
    }


def states_needed(plans: dict[str, dict[str, dict[str, Any]]]) -> list[dict[str, Any]]:
    """Unique (seed, wake_start) states needed by all arms, max 2 per seed.

    plans is str(seed) -> {arm: arm record}. Each returned state is listed once
    with the arms that must reuse its single answer byte-for-byte.
    """
    found: dict[str, dict[str, Any]] = {}
    for seed in SEEDS:
        plan = plans[str(seed)]
        for arm in ARMS:
            a = plan[arm]
            key = a["state_key"]
            if key is None:
                continue
            s = a["wake_start"]
            if key != state_key(seed, s):
                raise ValueError("state key/wake mismatch for seed %d arm %s" % (seed, arm))
            st = found.get(key)
            if st is None:
                st = {
                    "state_key": key,
                    "seed": seed,
                    "wake_start": s,
                    "used_by": [],
                    "prompt_path": prompt_relpath(seed, s),
                    "answer_path": answer_relpath(seed, s),
                }
                found[key] = st
            if arm not in st["used_by"]:
                st["used_by"].append(arm)
    out = sorted(found.values(), key=lambda st: (st["seed"], st["wake_start"]))
    for st in out:
        st["used_by"] = [a for a in ARMS if a in st["used_by"]]
    return out


def schedule_sources(wake_start: int | None) -> list[str]:
    """30-period schedule: exactly 5 'llm' periods s..s+4 if triggered, else B*."""
    if wake_start is None:
        return ["baseline"] * NUM_PERIODS
    if type(wake_start) is not int or not (EVENT_T_MIN + 1 <= wake_start <= ACTIONABLE_T_MAX + 1):
        raise ValueError("invalid H71 wake_start")
    return [
        "llm" if wake_start <= t < wake_start + BLOCK_LEN else "baseline"
        for t in range(NUM_PERIODS)
    ]


def step_counts(sources: list[str]) -> dict[str, int]:
    return {"llm": sources.count("llm"), "baseline": sources.count("baseline")}


# ---------------------------------------------------------------------------
# Strict answer validation (same gates as H70; no repair, extraction or trim).
# ---------------------------------------------------------------------------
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


def validate_answer(text: str) -> tuple[list[list[float]] | None, str]:
    """parse_orders plus inclusive [0,3100] bounds. Returns (None, reason) on failure."""
    orders, note = parse_orders(text)
    if orders is None:
        return None, note
    summary = bounds_summary(orders)
    if summary["out_of_bounds"] != 0:
        return None, "%d order values outside [0,3100]" % summary["out_of_bounds"]
    return orders, "ok"


# ---------------------------------------------------------------------------
# Scoring: per-arm Q2 (H70 rule) and the descriptive Q3 event-increment rule.
# ---------------------------------------------------------------------------
def _entry_valid(e: Any) -> bool:
    """Only a cleanly validated outcome counts: 5 LLM + 25 B* or untouched 30 B*."""
    if not isinstance(e, dict):
        return False
    if e.get("valid") is not True or e.get("fallback") is not False:
        return False
    if e.get("profit") is None:
        return False
    steps = (e.get("n_llm_steps"), e.get("n_baseline_steps"))
    return steps in ((BLOCK_LEN, NUM_PERIODS - BLOCK_LEN), (0, NUM_PERIODS))


def _gain_pct(profit: Any, bstar: Any) -> Decimal:
    return Decimal(100) * (
        Decimal(str(float(profit))) / Decimal(str(float(bstar))) - Decimal(1)
    )


def summarize_arm(entries: dict[str, dict[str, Any]]) -> dict[str, Any]:
    """Q2 for one arm over the six seeds (untouched event_only zeros included)."""
    ordered = [entries.get(str(seed)) if isinstance(entries, dict) else None for seed in SEEDS]
    valid = [e for e in ordered if _entry_valid(e)]
    gains = [_gain_pct(e["profit"], e["Bstar"]) for e in valid]
    beat = sum(1 for e in valid if float(e["profit"]) > float(e["Bstar"]))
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
    q2_pass = bool(
        len(valid) == len(SEEDS)
        and beat >= ARM_MIN_BEATS
        and mean_gain is not None
        and mean_gain >= ARM_MIN_MEAN_GAIN_PCT
    )
    return {
        "n_valid": len(valid),
        "n_beat": beat,
        "n_seeds": len(SEEDS),
        "mean_gain_pct": round(float(mean_gain), 3) if mean_gain is not None else None,
        "median_gain_pct": round(float(median_gain), 3) if median_gain is not None else None,
        "Q2_pass": q2_pass,
        "n_triggered_valid": sum(
            1 for e in valid
            if (e.get("n_llm_steps"), e.get("n_baseline_steps")) == (BLOCK_LEN, NUM_PERIODS - BLOCK_LEN)
        ),
        "n_untouched_valid": sum(
            1 for e in valid
            if (e.get("n_llm_steps"), e.get("n_baseline_steps")) == (0, NUM_PERIODS)
        ),
        "Q2_rule": "n_valid==6 and n_beat>=4 and unrounded mean_gain_pct>=1.0",
    }


def _early_event_seeds(seed_results: dict[str, Any]) -> list[int]:
    out: list[int] = []
    for seed in SEEDS:
        rec = seed_results.get(str(seed))
        fa = rec.get("first_actionable") if isinstance(rec, dict) else None
        if type(fa) is int and EVENT_T_MIN <= fa < WATCHDOG_T:
            out.append(seed)
    return out


def q3_event_increment(seed_results: dict[str, Any]) -> dict[str, Any]:
    """Q3: descriptive positive increment signal for the event channel.

    delta_pp(seed) = 100*(W_hybrid - W_scheduled_only)/B* = hybrid gain% minus
    scheduled_only gain% at full precision. Positive signal iff at least 2 seeds
    have an actionable first event strictly before t=15, both compared arms are
    valid on every such seed, and the mean delta_pp > 0 strictly.
    """
    early = _early_event_seeds(seed_results)
    per_seed: list[dict[str, Any]] = []
    deltas: list[Decimal] = []
    unavailable: list[int] = []
    for seed in early:
        rec = seed_results[str(seed)]
        arms = rec.get("arms") if isinstance(rec.get("arms"), dict) else {}
        h = arms.get("hybrid")
        s = arms.get("scheduled_only")
        b = rec.get("Bstar")
        ok_b = (
            isinstance(b, (int, float))
            and not isinstance(b, bool)
            and math.isfinite(float(b))
            and float(b) > 0
        )
        if not (ok_b and _entry_valid(h) and _entry_valid(s)):
            unavailable.append(seed)
            continue
        d = (
            Decimal(100) * (Decimal(str(float(h["profit"]))) - Decimal(str(float(s["profit"]))))
            / Decimal(str(float(b)))
        )
        deltas.append(d)
        per_seed.append({"seed": seed, "hybrid_minus_scheduled_pct_points": round(float(d), 4)})
    mean_delta = sum(deltas, Decimal(0)) / Decimal(len(deltas)) if deltas else None
    complete = bool(len(early) >= Q3_MIN_EARLY_SEEDS and not unavailable and len(deltas) == len(early))
    positive = bool(complete and mean_delta is not None and mean_delta > 0)
    return {
        "status": Q3_POSITIVE_LABEL if positive else Q3_NOT_SUPPORTED,
        "positive_signal": positive,
        "early_event_seeds": early,
        "n_early_event_seeds": len(early),
        "min_early_seeds_required": Q3_MIN_EARLY_SEEDS,
        "definition": (
            "per-seed delta_pp = 100*(W_hybrid - W_scheduled_only)/B* "
            "(= hybrid gain% minus scheduled_only gain%, unrounded); mean over early seeds "
            "(actionable first event strictly t<15); positive iff n_early>=2, every compared "
            "arm valid on those seeds, and mean delta_pp > 0 strictly"
        ),
        "per_seed_delta_pp": per_seed,
        "mean_delta_pp": round(float(mean_delta), 4) if mean_delta is not None else None,
        "missing_or_invalid": unavailable,
        "note": (
            "Descriptive synthetic-pilot signal only. When no early events exist, arm "
            "relations are fixed by shared answers and are not independent evidence; "
            "an event_only win at t>=16 does not satisfy Q3 and is not pure-event efficacy."
        ),
    }


def summarize_h71(
    seed_results: dict[str, Any], unique_states: list[dict[str, Any]]
) -> dict[str, Any]:
    """Assemble per-arm Q2 summaries, early seeds, sharing audit and Q3."""
    arms = {}
    for arm in ARMS:
        entries = {}
        for seed in SEEDS:
            rec = seed_results.get(str(seed))
            a = rec.get("arms") if isinstance(rec, dict) else None
            entries[str(seed)] = a.get(arm) if isinstance(a, dict) else None
        arms[arm] = summarize_arm(entries)
    early = _early_event_seeds(seed_results)
    shared = [st["state_key"] for st in unique_states if len(st.get("used_by", [])) >= 2]
    return {
        "arms": arms,
        "early_event_seeds": early,
        "n_early_event_seeds": len(early),
        "unique_state_count": len(unique_states),
        "shared_keys": shared,
        "Q2_pass_by_arm": {arm: arms[arm]["Q2_pass"] for arm in ARMS},
        "Q2_any_pass": any(arms[arm]["Q2_pass"] for arm in ARMS),
        "Q3_event_increment": q3_event_increment(seed_results),
    }
