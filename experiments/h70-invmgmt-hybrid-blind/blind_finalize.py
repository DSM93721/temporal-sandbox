"""H70 finalize: validate six reader answers, replay the hybrid block, score.

Run only by the registered coordinator after all reader attempts finish.
Missing or invalid answers are reported as failures, never repaired/replaced.
This script makes no LLM calls and writes results_h70.json.
"""

import json
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

from hybrid_h70 import (  # noqa: E402
    SEEDS,
    bounds_summary,
    parse_orders,
    summarize_h70,
)

DEPENDENCY_ROOT = os.path.join(
    os.path.dirname(HERE), "h63-invmgmt-pilot"
)
sys.path.insert(0, os.path.join(DEPENDENCY_ROOT, "deps"))
sys.path.insert(0, os.path.join(DEPENDENCY_ROOT, "ref"))
from gym_invmgmt import CoreEnv  # noqa: E402
from agents.llm_policy_agent import LLMPolicyAgent  # noqa: E402
from agents.heuristic_utils import BaseHeuristicAgent  # noqa: E402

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


def make_agent(env):
    agent = object.__new__(LLMPolicyAgent)
    BaseHeuristicAgent.__init__(agent, env, is_blind=True)
    agent.policy_params = dict(DEFAULT)
    agent.total_queries = 1
    agent.parse_failures = 0
    return agent


def replay(seed, wake_start, orders):
    """Replay raw validated orders only; out-of-bounds inputs raise, never clip."""
    matrix = np.asarray(orders, dtype=float)
    if matrix.shape != (5, 11) or not np.all(np.isfinite(matrix)):
        raise ValueError("orders must be a finite 5x11 matrix")
    if not isinstance(wake_start, int) or not (9 <= wake_start <= 16):
        raise ValueError("invalid H70 wake_start")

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
        if wake_start <= t < wake_start + 5:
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

    if len(rewards) != 30:
        raise RuntimeError("replay did not produce exactly 30 periods")
    if sources.count("llm") != 5 or sources.count("baseline") != 25:
        raise RuntimeError("replay schedule is not exactly 5 LLM + 25 B* periods")
    profit = float(np.sum(env.P[: env.period, :]))
    return profit, rewards, sources


def main():
    with open(os.path.join(HERE, "plan.json"), encoding="utf-8") as fh:
        plan = json.load(fh)
    if plan.get("seeds") != SEEDS:
        raise ValueError("plan.json seeds do not match the H70 preregistration")
    if not isinstance(plan.get("results"), dict):
        raise ValueError("plan.json is missing per-seed results")

    entries = {}
    for seed in SEEDS:
        rec = plan["results"].get(str(seed))
        if not isinstance(rec, dict):
            raise ValueError("plan.json is missing seed %d" % seed)
        for key in (
            "Bstar",
            "event_alarms",
            "first_event_alarm",
            "trigger",
            "trigger_kind",
            "wake_start",
        ):
            if key not in rec:
                raise ValueError("plan.json seed %d missing %s" % (seed, key))
        s = rec["wake_start"]
        entry = {
            "seed": seed,
            "Bstar": rec["Bstar"],
            "event_alarms": rec["event_alarms"],
            "first_event_alarm": rec["first_event_alarm"],
            "trigger": rec["trigger"],
            "trigger_kind": rec["trigger_kind"],
            "wake_start": s,
            "profit": None,
            "gain_pct": None,
            "beat_Bstar": False,
            "q1": False,
            "fallback": None,
            "error": None,
        }
        answer_path = os.path.join(HERE, "answers", "seed%d.txt" % seed)
        if not os.path.exists(answer_path):
            entry["error"] = "missing answer file"
        else:
            try:
                with open(answer_path, encoding="utf-8-sig") as fh:
                    text = fh.read()
                orders, note = parse_orders(text)
                if orders is None:
                    entry["error"] = "parse/validation failed: " + note
                else:
                    summary = bounds_summary(orders)
                    entry.update(summary)
                    if summary["out_of_bounds"] != 0:
                        entry["error"] = (
                            "%d order values outside [0,3100]; not replayed"
                            % summary["out_of_bounds"]
                        )
                    else:
                        profit, rewards, sources = replay(seed, s, orders)
                        n_llm = sources.count("llm")
                        n_baseline = sources.count("baseline")
                        entry.update(
                            profit=profit,
                            gain_pct=round(100.0 * (profit / rec["Bstar"] - 1.0), 3),
                            beat_Bstar=bool(profit > rec["Bstar"]),
                            q1=bool(n_llm == 5 and n_baseline == 25),
                            fallback=False,
                            n_llm_steps=n_llm,
                            n_baseline_steps=n_baseline,
                            block_subtotal=round(sum(rewards[s:s + 5]), 3),
                        )
            except Exception as exc:  # Report failure; do not retry or repair.
                entry.update(
                    profit=None,
                    gain_pct=None,
                    beat_Bstar=False,
                    q1=False,
                    fallback=None,
                    error="replay/validation error: %s: %s"
                    % (type(exc).__name__, exc),
                )
        entries[str(seed)] = entry
        print(
            seed,
            {
                k: entry.get(k)
                for k in (
                    "Bstar",
                    "first_event_alarm",
                    "trigger_kind",
                    "wake_start",
                    "profit",
                    "gain_pct",
                    "beat_Bstar",
                    "q1",
                    "error",
                )
            },
        )

    overall = summarize_h70(entries)
    output = dict(entries)
    output["overall"] = overall
    with open(
        os.path.join(HERE, "results_h70.json"),
        "w",
        encoding="utf-8",
        newline="\n",
    ) as fh:
        json.dump(output, fh, ensure_ascii=False, indent=2, allow_nan=False)
    print("overall", overall)


if __name__ == "__main__":
    main()
