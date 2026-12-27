"""H70 blind plan builder: B* baseline plus event/watchdog wake selection.

Run only by the registered coordinator after preregistration. Deterministic;
this script makes no LLM calls. It writes prompts/states/plan.json for all six
registered seeds and must not be run more than once for H70.

Usage: <python> blind_run.py
"""

import json
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

from hybrid_h70 import (  # noqa: E402
    DEMAND_THRESHOLD,
    EVENT_T_MIN,
    SEEDS,
    WATCHDOG_T,
    Z_THRESHOLD,
    derive_trigger,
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
STATIC = """You are a supply-chain inventory planner. Decide from the information below only. Do NOT use any tools, do NOT read files, do NOT ask questions (besides reading this prompt file).

NETWORK (static, fixed for the episode): divergent multi-echelon lost-sales supply chain.
- Nodes: 1 retailer; distributors 2 and 3; factories 4, 5, 6; raw-material suppliers 7 and 8; market 0.
- Order links (index: from->to, delivery lead time L periods, unit transfer price p):
  0: 2->1 L=5 p=1.5
  1: 3->1 L=3 p=1.6
  2: 4->2 L=8 p=1.0
  3: 4->3 L=10 p=0.8
  4: 5->2 L=9 p=0.7
  5: 6->2 L=11 p=0.75
  6: 6->3 L=12 p=0.8
  7: 7->4 L=0 p=0.15
  8: 7->5 L=1 p=0.05
  9: 8->5 L=2 p=0.07
  10: 8->6 L=0 p=0.2
- Initial on-hand: node1=100, node2=110, node3=80, node4=400, node5=350, node6=380; raw-material suppliers 7 and 8 have unlimited supply.
- Holding cost per unit per period: node1 0.03, node2 0.02, node3 0.015, node4 0.012, node5 0.013, node6 0.011.
- Episode length 30 periods. Unmet demand is lost. Each period's reward = revenue - purchasing - operating - holding - lost-sales penalty. An order on link i placed in period t arrives after L_i periods, subject to the supplying node's available stock/capacity. Action range per link: 0..3100 units.
- Demand: total market demand per period is stochastic with upward trend and seasonality; large positive demand shocks may occur. Early-period demand is around 20-30 units/period.

STATE AT START OF PERIOD t={t} (periods remaining: {rem}):
{state}
(in_transit_by_link_0to10 = pipeline stock already on its way on each link, arriving later; on_hand = current stock at each node.)

TASK: choose the order quantities for the next 5 periods (t={t}..{t4}) on all 11 links.
Return ONLY one JSON object of the form:
{{"orders": [[o0,...,o10], [o0,...,o10], [o0,...,o10], [o0,...,o10], [o0,...,o10]]}}
- exactly 5 rows (one per period, chronological) and exactly 11 numbers per row in link-index order 0..10, each number in [0, 3100].
No markdown, no explanation, no extra keys."""


def make_agent(env):
    agent = object.__new__(LLMPolicyAgent)
    BaseHeuristicAgent.__init__(agent, env, is_blind=True)
    agent.policy_params = dict(DEFAULT)
    agent.total_queries = 1
    agent.parse_failures = 0
    return agent


def rollout_baseline(seed):
    """Same B* rollout and snapshots as H69's canonical baseline."""
    env = CoreEnv(**KW)
    obs, _ = env.reset(seed=seed)
    agent = make_agent(env)
    done = False
    t = 0
    while not done:
        action = agent.get_action(obs, t)
        obs, reward, terminated, truncated, _ = env.step(action)
        done = terminated or truncated
        t += 1

    # Rebuild saved state snapshots during a fresh run, as in H69.
    env2 = CoreEnv(**KW)
    obs, _ = env2.reset(seed=seed)
    agent2 = make_agent(env2)
    snaps = []
    done = False
    tt = 0
    rewards = []
    while not done:
        if tt == 0:
            snaps.append(
                {
                    "X": [round(float(x), 2) for x in env2.X[0]],
                    "Y": [round(float(x), 2) for x in env2.Y[0]],
                }
            )
        action = agent2.get_action(obs, tt)
        obs, reward, terminated, truncated, _ = env2.step(action)
        rewards.append(float(reward))
        done = terminated or truncated
        tt += 1
        if tt < 30:
            snaps.append(
                {
                    "X": [round(float(x), 2) for x in env2.X[tt]],
                    "Y": [round(float(x), 2) for x in env2.Y[tt]],
                }
            )
    if tt != 30 or len(snaps) != 30:
        raise RuntimeError("B* rollout did not produce exactly 30 periods")
    profit = float(np.sum(env2.P[: env2.period, :]))
    demand = [float(x) for x in np.sum(env2.D[:30], axis=1)]
    unmet = [float(x) for x in np.sum(env2.U[:30], axis=1)]
    return {
        "profit": profit,
        "D": demand,
        "rewards": rewards,
        "snaps": snaps,
        "U": unmet,
    }


def state_packet(base, t):
    rewards = base["rewards"]
    demand = base["D"]
    snaps = base["snaps"]
    return {
        "current_period_t": t,
        "periods_remaining": 30 - t,
        "realized_total_demand_last_up_to_5": [
            round(x, 1) for x in demand[max(0, t - 5):t]
        ],
        "per_period_reward_last_up_to_5": [
            round(x, 2) for x in rewards[max(0, t - 5):t]
        ],
        "cumulative_reward_so_far": round(sum(rewards[:t]), 2),
        "cumulative_unmet_demand_so_far": round(sum(base["U"][:t]), 2),
        "on_hand_by_node_1to6": {
            str(i): snaps[t]["X"][i] for i in range(1, 7)
        },
        "in_transit_by_link_0to10": snaps[t]["Y"][:11],
        "unmet_last_period": round(base["U"][t - 1], 2) if t > 0 else 0.0,
    }


def main():
    plan_path = os.path.join(HERE, "plan.json")
    if os.path.exists(plan_path):
        raise FileExistsError(
            "H70 plan.json already exists; one chance only, refusing rerun"
        )
    os.makedirs(os.path.join(HERE, "prompts"), exist_ok=True)
    os.makedirs(os.path.join(HERE, "states"), exist_ok=True)
    os.makedirs(os.path.join(HERE, "answers"), exist_ok=True)
    plan = {
        "experiment": "H70",
        "mechanism": "event + bounded silent watchdog",
        "seeds": list(SEEDS),
        "threshold_z": Z_THRESHOLD,
        "floor_D": DEMAND_THRESHOLD,
        "event_window": [EVENT_T_MIN, 29],
        "watchdog_t": WATCHDOG_T,
        "ratio_filter": None,
        "llm_block_periods": 5,
        "results": {},
    }
    lines = []
    for seed in SEEDS:
        base = rollout_baseline(seed)
        trig = derive_trigger(base["D"])
        s = trig["wake_start"]
        rec = {
            "seed": seed,
            "Bstar": base["profit"],
            "D": [round(x, 1) for x in base["D"]],
            "z": trig["scan"],
            "event_alarms": trig["event_alarms"],
            "first_event_alarm": trig["first_event_alarm"],
            "trigger": trig["trigger"],
            "trigger_kind": trig["trigger_kind"],
            "wake_start": s,
        }
        pkt = state_packet(base, s)
        rec["state_packet"] = pkt
        txt = STATIC.format(
            t=s,
            rem=30 - s,
            t4=s + 4,
            state=json.dumps(pkt, separators=(",", ":")),
        )
        prompt_path = os.path.join(HERE, "prompts", "seed%d.txt" % seed)
        with open(prompt_path, "w", encoding="utf-8", newline="\n") as fh:
            fh.write(txt)
        rec["prompt_path"] = prompt_path
        state_plan = {
            "seed": seed,
            "trigger": trig["trigger"],
            "trigger_kind": trig["trigger_kind"],
            "wake_start": s,
            "event_alarms": trig["event_alarms"],
            "first_event_alarm": trig["first_event_alarm"],
            "state_packet": pkt,
            "prompt_path": prompt_path,
        }
        with open(
            os.path.join(HERE, "states", "seed%d_plan.json" % seed),
            "w",
            encoding="utf-8",
            newline="\n",
        ) as fh:
            json.dump(state_plan, fh, ensure_ascii=False, indent=2, allow_nan=False)
        plan["results"][str(seed)] = rec
        lines.append(
            "seed %d: B*=%.4f trigger=%d kind=%s wake_start=%d "
            "first_event=%s event_alarms=%s"
            % (
                seed,
                base["profit"],
                trig["trigger"],
                trig["trigger_kind"],
                s,
                trig["first_event_alarm"],
                trig["event_alarms"],
            )
        )
    with open(plan_path, "w", encoding="utf-8", newline="\n") as fh:
        json.dump(plan, fh, ensure_ascii=False, indent=2, allow_nan=False)
    print("\n".join(lines))


if __name__ == "__main__":
    main()
