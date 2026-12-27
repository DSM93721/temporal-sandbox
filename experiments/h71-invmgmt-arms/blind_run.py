"""H71 blind plan builder: B* baseline plus three-arm wake selection.

Run ONLY by the fresh coordinator after PREREG.md is frozen and the parent has
dispatched the blind run. Deterministic; this script makes no LLM calls and
never edits answers. It recomputes the six B* rollouts, the H70 event scan
(t=8..29), the three arm schedules, and writes plan.json, states/*.json and
prompts/seed<k>_s<s>.txt for every unique (seed, wake_start) state exactly once.

Usage: <python> blind_run.py     (one chance only; refuses a rerun)
"""

import hashlib
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

from h71_arms import (  # noqa: E402
    ACTIONABLE_T_MAX,
    ARMS,
    BLOCK_LEN,
    DEMAND_THRESHOLD,
    EVENT_T_MAX,
    EVENT_T_MIN,
    SEEDS,
    SIGMA_FLOOR,
    WATCHDOG_T,
    Z_THRESHOLD,
    answer_relpath,
    derive_arms,
    event_scan,
    prompt_relpath,
    state_relpath,
    states_needed,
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


def rollout_baseline(seed):
    """Same B* rollout and snapshots as H69/H70's canonical baseline."""
    import numpy as np

    CoreEnv, _, _ = _load_env_deps()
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

    # Rebuild saved state snapshots during a fresh run, as in H69/H70.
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
    """State at the start of period t (H70 state_packet, verbatim behavior)."""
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
            "H71 plan.json already exists; one chance only, refusing rerun"
        )
    prereg_path = os.path.join(HERE, "PREREG.md")
    if not os.path.isfile(prereg_path):
        raise FileNotFoundError("H71 PREREG.md must be frozen before the blind run")
    with open(prereg_path, "rb") as fh:
        prereg_sha = hashlib.sha256(fh.read()).hexdigest()
    for sub in ("prompts", "states", "answers"):
        d = os.path.join(HERE, sub)
        if os.path.isdir(d) and os.listdir(d):
            raise FileExistsError(
                "H71 %s already has files; refusing a second blind pass" % sub
            )
    for sub in ("prompts", "states", "answers"):
        os.makedirs(os.path.join(HERE, sub), exist_ok=True)

    plan = {
        "experiment": "H71",
        "mechanism": "scheduled_only vs event_only vs hybrid; one fresh reader per unique (seed,wake_start) state",
        "prereg_sha256": prereg_sha,
        "seeds": list(SEEDS),
        "arms": list(ARMS),
        "threshold_z": Z_THRESHOLD,
        "floor_D": DEMAND_THRESHOLD,
        "sigma_floor": SIGMA_FLOOR,
        "sigma_rule": "prior 6 periods, OLS one-step forecast, 4 expanding residuals, m-1 denominator, floor 3.0",
        "event_scan_window": [EVENT_T_MIN, EVENT_T_MAX],
        "actionable_window": [EVENT_T_MIN, ACTIONABLE_T_MAX],
        "watchdog_t": WATCHDOG_T,
        "ratio_filter": None,
        "llm_block_periods": BLOCK_LEN,
        "answer_format": {
            "top_level_keys": ["orders"],
            "rows": 5,
            "cols": 11,
            "finite_non_bool": True,
            "bounds": [0.0, 3100.0],
        },
        "results": {},
        "unique_states": [],
    }
    bases = {}
    arm_plans = {}
    for seed in SEEDS:
        base = rollout_baseline(seed)
        scan = event_scan(base["D"])
        trig = derive_arms(scan, seed)
        rec = {
            "seed": seed,
            "Bstar": base["profit"],
            "D": [round(x, 1) for x in base["D"]],
            "z": scan,
            "all_events": trig["all_events"],
            "actionable_events": trig["actionable_events"],
            "first_event_alarm": trig["first_event_alarm"],
            "first_actionable": trig["first_actionable"],
            "early_event": trig["early_event"],
            "arms": trig["arms"],
            "state_packets": {},
        }
        bases[seed] = base
        arm_plans[str(seed)] = trig["arms"]
        plan["results"][str(seed)] = rec

    states = states_needed(arm_plans)
    if len(states) > 2 * len(SEEDS):
        raise AssertionError("more than 2 unique states per seed")
    for st in states:
        seed = st["seed"]
        s = st["wake_start"]
        base = bases[seed]
        pkt = state_packet(base, s)
        plan["results"][str(seed)]["state_packets"][str(s)] = pkt
        txt = STATIC.format(
            t=s,
            rem=30 - s,
            t4=s + 4,
            state=json.dumps(pkt, separators=(",", ":")),
        )
        with open(os.path.join(HERE, st["prompt_path"]), "w", encoding="utf-8", newline="\n") as fh:
            fh.write(txt)
        meta = {
            "experiment": "H71",
            "state_key": st["state_key"],
            "seed": seed,
            "wake_start": s,
            "used_by": st["used_by"],
            "state_packet": pkt,
            "prompt_path": st["prompt_path"],
            "answer_path": st["answer_path"],
        }
        with open(os.path.join(HERE, state_relpath(seed, s)), "w", encoding="utf-8", newline="\n") as fh:
            json.dump(meta, fh, ensure_ascii=False, indent=2, allow_nan=False)
    plan["unique_states"] = states
    plan["unique_state_count"] = len(states)
    with open(plan_path, "w", encoding="utf-8", newline="\n") as fh:
        json.dump(plan, fh, ensure_ascii=False, indent=2, allow_nan=False)

    lines = []
    for seed in SEEDS:
        rec = plan["results"][str(seed)]
        arm_txt = "; ".join(
            "%s: trigger=%s wake=%s kind=%s key=%s"
            % (
                arm,
                rec["arms"][arm]["trigger"],
                rec["arms"][arm]["wake_start"],
                rec["arms"][arm]["trigger_kind"],
                rec["arms"][arm]["state_key"],
            )
            for arm in ARMS
        )
        lines.append(
            "seed %d: B*=%.4f all_events=%s actionable=%s first_actionable=%s early=%s | %s"
            % (
                seed,
                rec["Bstar"],
                rec["all_events"],
                rec["actionable_events"],
                rec["first_actionable"],
                rec["early_event"],
                arm_txt,
            )
        )
    lines.append(
        "unique_states=%d shared_keys=%s"
        % (len(states), [st["state_key"] for st in states if len(st["used_by"]) >= 2])
    )
    print("\n".join(lines))


if __name__ == "__main__":
    main()
