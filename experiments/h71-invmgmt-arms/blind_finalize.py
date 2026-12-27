"""H71 finalize: strictly validate unique-state answers, replay arms, score.

Run ONLY by the fresh coordinator after every reader attempt has finished (the
fresh verifier may re-run bounded checks on copies). No LLM calls. Missing or
invalid answers are reported as arm failures: never repaired, extracted,
clipped, retried or replaced. Writes results_h71.json exactly once.
"""

import hashlib
import json
import math
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

from h71_arms import (  # noqa: E402
    ACTIONABLE_T_MAX,
    ARMS,
    BLOCK_LEN,
    EVENT_T_MAX,
    EVENT_T_MIN,
    NUM_PERIODS,
    SEEDS,
    WATCHDOG_T,
    alarm_condition,
    answer_stem,
    bounds_summary,
    derive_arms,
    state_key,
    states_needed,
    summarize_h71,
    validate_answer,
)

DEPENDENCY_ROOT = os.path.join(
    os.path.dirname(HERE), "h63-invmgmt-pilot"
)
KW = dict(
    scenario="network",
    demand_config={
        "type": "combined_chaos",
        "effects": ["trend", "seasonal", "shock"],
        "base_mu": 20,
        "use_goodwill": False,
    },
    num_periods=30,
    backlog=False,
)
DEFAULT = {
    "demand_multiplier": 1.0,
    "safety_z": 1.0,
    "order_cap_fraction": 0.35,
    "retail_multiplier": 1.0,
    "distribution_multiplier": 0.8,
    "factory_multiplier": 0.6,
}


def _load_env_deps():
    """Import the frozen H70/H63 dependency stack lazily (never at module import)."""
    for name in ("deps", "ref"):
        p = os.path.join(DEPENDENCY_ROOT, name)
        if p not in sys.path:
            sys.path.insert(0, p)
    from gym_invmgmt import CoreEnv
    from agents.llm_policy_agent import LLMPolicyAgent
    from agents.heuristic_utils import BaseHeuristicAgent
    return CoreEnv, LLMPolicyAgent, BaseHeuristicAgent


def make_agent(env):
    _, LLMPolicyAgent, BaseHeuristicAgent = _load_env_deps()
    agent = object.__new__(LLMPolicyAgent)
    BaseHeuristicAgent.__init__(agent, env, is_blind=True)
    agent.policy_params = dict(DEFAULT)
    agent.total_queries = 1
    agent.parse_failures = 0
    return agent


def replay(seed, wake_start, orders):
    """Replay raw validated orders only; out-of-bounds inputs raise, never clip.

    wake_start s in 9..25: use the answer rows for t=s..s+4 and the B* agent
    action for every other period. Exactly 5 LLM + 25 B* steps are required.
    """
    if type(wake_start) is not int or not (EVENT_T_MIN + 1 <= wake_start <= ACTIONABLE_T_MAX + 1):
        raise ValueError("invalid H71 wake_start")
    matrix = np.asarray(orders, dtype=float)
    if matrix.shape != (5, 11) or not np.all(np.isfinite(matrix)):
        raise ValueError("orders must be a finite 5x11 matrix")
    if np.any(matrix < 0.0) or np.any(matrix > 3100.0):
        raise ValueError("orders outside frozen [0,3100] bounds; refusing clip")

    CoreEnv, _, _ = _load_env_deps()
    env = CoreEnv(**KW)
    obs, _ = env.reset(seed=seed)
    agent = make_agent(env)
    low = np.asarray(env.action_space.low, dtype=float)
    high = np.asarray(env.action_space.high, dtype=float)
    if np.any(matrix < low) or np.any(matrix > high):
        raise ValueError("orders outside environment action bounds; refusing clip")

    done = False
    t = 0
    rewards = []
    sources = []
    while not done:
        if wake_start <= t < wake_start + BLOCK_LEN:
            action = matrix[t - wake_start].copy()
            source = "llm"
        else:
            action = agent.get_action(obs, t)
            source = "baseline"
        obs, reward, terminated, truncated, _ = env.step(action)
        rewards.append(float(reward))
        sources.append(source)
        done = terminated or truncated
        t += 1

    if len(rewards) != NUM_PERIODS:
        raise RuntimeError("replay did not produce exactly 30 periods")
    if sources.count("llm") != BLOCK_LEN or sources.count("baseline") != NUM_PERIODS - BLOCK_LEN:
        raise RuntimeError("replay schedule is not exactly 5 LLM + 25 B* periods")
    profit = float(np.sum(env.P[: env.period, :]))
    return profit, rewards, sources


def _validate_plan(plan):
    """Structural/integrity checks only; returns per-seed derived triggers."""
    if not isinstance(plan, dict) or plan.get("experiment") != "H71":
        raise ValueError("plan.json is not an H71 plan")
    if plan.get("seeds") != SEEDS:
        raise ValueError("plan.json seeds do not match the H71 preregistration")
    if plan.get("arms") != list(ARMS):
        raise ValueError("plan.json arms do not match the H71 preregistration")
    if plan.get("watchdog_t") != WATCHDOG_T or plan.get("actionable_window") != [EVENT_T_MIN, ACTIONABLE_T_MAX]:
        raise ValueError("plan.json frozen trigger constants do not match H71")
    prereg_path = os.path.join(HERE, "PREREG.md")
    if not os.path.isfile(prereg_path):
        raise ValueError("PREREG.md missing; cannot verify freeze hash")
    with open(prereg_path, "rb") as fh:
        actual_sha = hashlib.sha256(fh.read()).hexdigest()
    if plan.get("prereg_sha256") != actual_sha:
        raise ValueError("PREREG.md changed after plan.json was written; refusing to score")
    results = plan.get("results")
    if not isinstance(results, dict):
        raise ValueError("plan.json is missing per-seed results")

    derived = {}
    for seed in SEEDS:
        rec = results.get(str(seed))
        if not isinstance(rec, dict):
            raise ValueError("plan.json is missing seed %d" % seed)
        for key in ("Bstar", "z", "all_events", "first_actionable", "arms"):
            if key not in rec:
                raise ValueError("plan.json seed %d missing %s" % (seed, key))
        b = rec["Bstar"]
        if isinstance(b, bool) or not isinstance(b, (int, float)) or not math.isfinite(float(b)) or float(b) <= 0:
            raise ValueError("plan.json seed %d has invalid Bstar" % seed)
        stored_arms = rec["arms"]
        if not isinstance(stored_arms, dict):
            raise ValueError("plan.json seed %d arms is not an object" % seed)
        # Re-derive triggers from the stored scan's alarm flags. If the stored
        # flags or counts were edited, the arms check below catches it.
        scan = rec["z"]
        if not isinstance(scan, list) or len(scan) != EVENT_T_MAX - EVENT_T_MIN + 1:
            raise ValueError("plan.json seed %d z scan is not the t=8..29 window" % seed)
        clean_scan = []
        for i, row in enumerate(scan):
            if not isinstance(row, dict) or row.get("t") != EVENT_T_MIN + i:
                raise ValueError("plan.json seed %d z scan is not ordered t=8..29" % seed)
            try:
                z = float(row["z"])
                d_now = float(row["D"])
            except (KeyError, TypeError, ValueError):
                raise ValueError("plan.json seed %d z row %d lacks finite z/D" % (seed, EVENT_T_MIN + i))
            if not (math.isfinite(z) and math.isfinite(d_now)):
                raise ValueError("plan.json seed %d z row %d has non-finite z/D" % (seed, EVENT_T_MIN + i))
            alarm = row.get("alarm")
            if not isinstance(alarm, bool):
                raise ValueError("plan.json seed %d z row %d alarm is not bool" % (seed, EVENT_T_MIN + i))
            if alarm != alarm_condition(z, d_now):
                raise ValueError("plan.json seed %d z row %d alarm disagrees with frozen z/D rule" % (seed, EVENT_T_MIN + i))
            clean_scan.append({"t": row["t"], "alarm": alarm})
        trig = derive_arms(clean_scan, seed)
        for arm in ARMS:
            stored = stored_arms.get(arm)
            if not isinstance(stored, dict) or any(stored.get(k) != trig["arms"][arm][k] for k in ("arm", "seed", "trigger", "trigger_kind", "wake_start", "state_key")):
                raise ValueError("plan.json arm plan mismatch for seed %d arm %s" % (seed, arm))
            if set(stored.keys()) != set(trig["arms"][arm].keys()):
                raise ValueError("plan.json arm record has unexpected fields for seed %d arm %s" % (seed, arm))
        if rec["first_actionable"] != trig["first_actionable"]:
            raise ValueError("plan.json first_actionable mismatch for seed %d" % seed)
        if rec["all_events"] != trig["all_events"]:
            raise ValueError("plan.json all_events mismatch for seed %d" % seed)
        derived[str(seed)] = trig

    plans = {str(seed): derived[str(seed)]["arms"] for seed in SEEDS}
    expected_states = states_needed(plans)
    plan_states = plan.get("unique_states")
    if plan.get("unique_state_count") != len(expected_states) or not isinstance(plan_states, list) or len(plan_states) != len(expected_states):
        raise ValueError("plan.json unique_states count mismatch")
    for got, want in zip(plan_states, expected_states):
        for k in ("state_key", "seed", "wake_start", "used_by", "prompt_path", "answer_path"):
            if not isinstance(got, dict) or got.get(k) != want[k]:
                raise ValueError("plan.json unique_states differs from derived states (%s)" % k)
    return derived, expected_states


def main():
    plan_path = os.path.join(HERE, "plan.json")
    out_path = os.path.join(HERE, "results_h71.json")
    if os.path.exists(out_path):
        raise FileExistsError("results_h71.json already exists; refusing to overwrite one-chance results")
    with open(plan_path, encoding="utf-8") as fh:
        plan = json.load(fh)
    derived, states = _validate_plan(plan)
    results = plan["results"]

    # ---- One strict validation + one replay per unique (seed, wake_start). ----
    state_results = {}
    for st in states:
        key = st["state_key"]
        seed = st["seed"]
        s = st["wake_start"]
        res = {
            "state_key": key,
            "seed": seed,
            "wake_start": s,
            "used_by": list(st["used_by"]),
            "prompt_path": st["prompt_path"],
            "answer_path": st["answer_path"],
            "valid": False,
            "error": None,
            "profit": None,
            "block_subtotal": None,
            "n_llm_steps": 0,
            "n_baseline_steps": 0,
            "order_summary": None,
        }
        # The answer path is constructed from the frozen key, never from plan text.
        apath = os.path.join(HERE, "answers", "%s.txt" % answer_stem(seed, s))
        if not os.path.exists(apath):
            res["error"] = "missing answer file"
        else:
            try:
                with open(apath, encoding="utf-8-sig") as fh:
                    raw_text = fh.read()
                orders, note = validate_answer(raw_text)
                if orders is None:
                    res["error"] = "parse/validation failed: " + note
                else:
                    res["order_summary"] = bounds_summary(orders)
                    profit, rewards, sources = replay(seed, s, orders)
                    n_llm = sources.count("llm")
                    n_baseline = sources.count("baseline")
                    if n_llm != BLOCK_LEN or n_baseline != NUM_PERIODS - BLOCK_LEN:
                        raise RuntimeError("replay schedule is not exactly 5 LLM + 25 B* periods")
                    res.update(
                        valid=True,
                        profit=profit,
                        block_subtotal=round(sum(rewards[s:s + BLOCK_LEN]), 3),
                        n_llm_steps=n_llm,
                        n_baseline_steps=n_baseline,
                    )
            except Exception as exc:  # report failure; never repair or retry
                res.update(
                    valid=False,
                    error="replay/validation error: %s: %s" % (type(exc).__name__, exc),
                    profit=None,
                    block_subtotal=None,
                    n_llm_steps=0,
                    n_baseline_steps=0,
                )
        state_results[key] = res

    # ---- Expand unique states onto arms; arms sharing a key reuse the same result. ----
    seed_results = {}
    for seed in SEEDS:
        rec = results[str(seed)]
        trig = derived[str(seed)]
        bstar = float(rec["Bstar"])
        arms_out = {}
        for arm in ARMS:
            a = trig["arms"][arm]
            if a["state_key"] is None:
                # event_only with no actionable event: by-design 30 B* periods.
                entry = {
                    "arm": arm, "seed": seed, "trigger": None, "trigger_kind": "none",
                    "wake_start": None, "state_key": None, "Bstar": bstar,
                    "profit": bstar, "gain_pct": 0.0, "beat_Bstar": False,
                    "valid": True, "fallback": False, "n_llm_steps": 0,
                    "n_baseline_steps": NUM_PERIODS, "block_subtotal": None,
                    "error": None, "answer_path": None,
                }
            else:
                sr = state_results[a["state_key"]]
                base_entry = {
                    "arm": arm, "seed": seed, "trigger": a["trigger"],
                    "trigger_kind": a["trigger_kind"], "wake_start": a["wake_start"],
                    "state_key": a["state_key"], "Bstar": bstar, "fallback": False,
                    "answer_path": sr["answer_path"],
                }
                if sr["valid"] is True and sr["profit"] is not None:
                    profit = float(sr["profit"])
                    entry = dict(base_entry)
                    entry.update(
                        profit=profit,
                        gain_pct=round(100.0 * (profit / bstar - 1.0), 3),
                        beat_Bstar=bool(profit > bstar),
                        valid=True,
                        n_llm_steps=sr["n_llm_steps"],
                        n_baseline_steps=sr["n_baseline_steps"],
                        block_subtotal=sr["block_subtotal"],
                        error=None,
                    )
                else:
                    entry = dict(base_entry)
                    entry.update(
                        profit=None, gain_pct=None, beat_Bstar=False, valid=False,
                        n_llm_steps=0, n_baseline_steps=0, block_subtotal=None,
                        error=sr["error"] or "state answer invalid",
                    )
            arms_out[arm] = entry
        seed_results[str(seed)] = {
            "seed": seed,
            "Bstar": bstar,
            "D": rec.get("D"),
            "all_events": trig["all_events"],
            "actionable_events": trig["actionable_events"],
            "first_event_alarm": trig["first_event_alarm"],
            "first_actionable": trig["first_actionable"],
            "early_event": trig["early_event"],
            "arms": arms_out,
        }

    unique_states = [state_results[st["state_key"]] for st in states]
    overall = summarize_h71(seed_results, unique_states)
    output = {
        "experiment": "H71",
        "prereg_sha256": plan.get("prereg_sha256"),
        "seeds": list(SEEDS),
        "arms_order": list(ARMS),
        "evidence_boundary": (
            "Synthetic n=6 pilot on gym-invmgmt 0.2.1; no Oracle, no public strong "
            "baseline, no net-benefit and no five-dimension measurement. Token totals "
            "are cumulative usage, not USD and not net savings."
        ),
        "seed_results": seed_results,
        "unique_states": unique_states,
        **overall,
        "C1": (
            "not measured here: (root rel_metrics terminal - 4,327,967) + all H71 "
            "subagent sessions from cost_h71_all.json must be <= 6,100,000 tokens"
        ),
    }
    with open(out_path, "w", encoding="utf-8", newline="\n") as fh:
        json.dump(output, fh, ensure_ascii=False, indent=2, allow_nan=False)

    for seed in SEEDS:
        sr = seed_results[str(seed)]
        arm_txt = " | ".join(
            "%s W=%s gain=%s beat=%s valid=%s trigger=%s wake=%s key=%s"
            % (
                arm,
                "None" if sr["arms"][arm]["profit"] is None else "%.4f" % sr["arms"][arm]["profit"],
                sr["arms"][arm]["gain_pct"],
                sr["arms"][arm]["beat_Bstar"],
                sr["arms"][arm]["valid"],
                sr["arms"][arm]["trigger"],
                sr["arms"][arm]["wake_start"],
                sr["arms"][arm]["state_key"],
            )
            for arm in ARMS
        )
        print("seed %d B*=%.4f first_actionable=%s all_events=%s | %s" % (
            seed, sr["Bstar"], sr["first_actionable"], sr["all_events"], arm_txt))
    for arm in ARMS:
        a = overall["arms"][arm]
        print("arm %s: n_valid=%s n_beat=%s n_seeds=%s mean_gain_pct=%s median=%s Q2_pass=%s" % (
            arm, a["n_valid"], a["n_beat"], a["n_seeds"], a["mean_gain_pct"], a["median_gain_pct"], a["Q2_pass"]))
    print("early_event_seeds=%s unique_state_count=%d shared_keys=%s" % (
        overall["early_event_seeds"], overall["unique_state_count"], overall["shared_keys"]))
    q3 = overall["Q3_event_increment"]
    print("Q3 status=%s mean_delta_pp=%s n_early=%s" % (q3["status"], q3["mean_delta_pp"], q3["n_early_event_seeds"]))


if __name__ == "__main__":
    main()
