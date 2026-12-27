"""H68 blind runner: for seeds 8101..8106, compute B* baseline, trend-residual monitor (pre-registered),
state packet at first alarm+1 and write prompt files + plan.json. Deterministic; no LLM calls here.
Usage: python blind_run.py
"""
import os, sys, json, math
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
H64 = os.path.join(os.path.dirname(HERE), "h63-invmgmt-pilot")
sys.path.insert(0, os.path.join(H64, "deps")); sys.path.insert(0, os.path.join(H64, "ref"))
from gym_invmgmt import CoreEnv
from agents.llm_policy_agent import LLMPolicyAgent
from agents.heuristic_utils import BaseHeuristicAgent

KW = dict(scenario="network", demand_config={"type": "combined_chaos", "effects": ["trend", "seasonal", "shock"], "base_mu": 20, "use_goodwill": False}, num_periods=30, backlog=False)
DEFAULT = {"demand_multiplier": 1.0, "safety_z": 1.0, "order_cap_fraction": 0.35, "retail_multiplier": 1.0, "distribution_multiplier": 0.8, "factory_multiplier": 0.6}
SEEDS = [8201, 8202, 8203, 8204, 8205, 8206]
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
    a = object.__new__(LLMPolicyAgent)
    BaseHeuristicAgent.__init__(a, env, is_blind=True)
    a.policy_params = dict(DEFAULT); a.total_queries = 1; a.parse_failures = 0
    return a


def ols_pred(y):
    n = len(y); xs = list(range(n)); mx = sum(xs) / n; my = sum(y) / n
    den = sum((x - mx) ** 2 for x in xs)
    slope = sum((x - mx) * (y[i] - my) for i, x in enumerate(xs)) / den if den else 0.0
    return my + slope * (n - mx)


def z_series(D):
    out = []
    for t in range(8, 30):
        y = D[t - 6:t]; pred = ols_pred(y)
        resid = [y[i] - ols_pred(y[:i]) for i in range(2, len(y))]
        sd = math.sqrt(sum(r * r for r in resid) / max(1, len(resid) - 1)) if len(resid) > 1 else 1.0
        sd = max(sd, 3.0)
        out.append({"t": t, "z": round((D[t] - pred) / sd, 3), "D": D[t], "pred": round(pred, 3), "sd": round(sd, 3)})
    return out


def rollout_baseline(seed):
    env = CoreEnv(**KW); obs, _ = env.reset(seed=seed); ag = make_agent(env)
    done = False; t = 0; rows = []
    while not done:
        a = ag.get_action(obs, t)
        obs, r, term, trunc, info = env.step(a)
        rows.append({"t": t, "reward": float(r), "D": float(np.sum(env.D[t])), "X": [round(float(x), 2) for x in env.X[t + 1]], "Y_after": [round(float(x), 2) for x in env.Y[t + 1]]})
        done = term or trunc; t += 1
    # need state at time t (before step t): X[t], Y[t], D[:t], P[:t], U[:t]
    # rebuild saved snapshots during a fresh run
    env2 = CoreEnv(**KW); obs, _ = env2.reset(seed=seed); ag2 = make_agent(env2)
    snaps = []; done = False; tt = 0; rewards = []
    while not done:
        if tt == 0:
            snaps.append({"X": [round(float(x), 2) for x in env2.X[0]], "Y": [round(float(x), 2) for x in env2.Y[0]]})
        a = ag2.get_action(obs, tt); obs, r, term, trunc, info = env2.step(a); rewards.append(float(r)); done = term or trunc; tt += 1
        if tt < 30:
            snaps.append({"X": [round(float(x), 2) for x in env2.X[tt]], "Y": [round(float(x), 2) for x in env2.Y[tt]]})
    profit = float(np.sum(env2.P[:env2.period, :])); D = [float(x) for x in np.sum(env2.D[:30], axis=1)]
    U = [float(x) for x in np.sum(env2.U[:30], axis=1)]
    return {"profit": profit, "D": D, "rewards": rewards, "snaps": snaps, "U": U, "env": env2}


def state_packet(base, t):
    rewards = base["rewards"]; D = base["D"]; snaps = base["snaps"]
    return {
        "current_period_t": t, "periods_remaining": 30 - t,
        "realized_total_demand_last_up_to_5": [round(x, 1) for x in D[max(0, t - 5):t]],
        "per_period_reward_last_up_to_5": [round(x, 2) for x in rewards[max(0, t - 5):t]],
        "cumulative_reward_so_far": round(sum(rewards[:t]), 2),
        "cumulative_unmet_demand_so_far": round(sum(base["U"][:t]), 2),
        "on_hand_by_node_1to6": {str(i): snaps[t]["X"][i] for i in range(1, 7)},
        "in_transit_by_link_0to10": snaps[t]["Y"][:11],
        "unmet_last_period": round(base["U"][t - 1], 2) if t > 0 else 0.0,
    }


if __name__ == "__main__":
    plan = {"seeds": SEEDS, "threshold_z": 2.0, "floor_D": 45, "warmup": 8, "results": {}}
    os.makedirs(os.path.join(HERE, "prompts"), exist_ok=True)
    os.makedirs(os.path.join(HERE, "states"), exist_ok=True)
    lines = []
    for seed in SEEDS:
        base = rollout_baseline(seed); D = base["D"]
        zs = z_series(D)
        alarms = [x["t"] for x in zs if x["z"] >= 2.0 and x["D"] >= 45 and x["D"] >= 1.4 * (sum(D[max(0, x["t"] - 5):x["t"]]) / min(5, x["t"]))]
        first = alarms[0] if alarms else None; s = first + 1 if first is not None else None
        rec = {"seed": seed, "Bstar": base["profit"], "D": [round(x, 1) for x in D], "z": zs, "alarms": alarms, "first_alarm": first, "wake_start": s}
        if s is not None and s < 30:
            pkt = state_packet(base, s)
            rec["state_packet"] = pkt
            txt = STATIC.format(t=s, rem=30 - s, t4=s + 4, state=json.dumps(pkt, separators=(",", ":")))
            ppath = os.path.join(HERE, "prompts", "seed%d.txt" % seed)
            open(ppath, "w", encoding="utf-8").write(txt)
            rec["prompt_path"] = ppath
            json.dump({"seed": seed, "wake_start": s, "state_packet": pkt, "prompt_path": ppath}, open(os.path.join(HERE, "states", "seed%d_plan.json" % seed), "w", encoding="utf-8"), indent=2)
        plan["results"][str(seed)] = rec
        lines.append(f"seed {seed}: B*={base['profit']:.4f} alarms={alarms} first={first} wake_start={s} z15={[x['z'] for x in zs if x['t']==15]} maxz_pre15={max([x['z'] for x in zs if x['t']<15] or [None])}")
    json.dump(plan, open(os.path.join(HERE, "plan.json"), "w", encoding="utf-8"), indent=2)
    print("\n".join(lines))
