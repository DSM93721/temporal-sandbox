"""H65 multi-seed block-planner helper.

Usage: python state_at_seed.py <seed> <t>
Replays decided blocks for <seed> from scratch and prints state packet at block start t
(t in 0,5,10,15,20,25); for t=30 prints final summary.
Reads answers/seed<seed>/blockNN.txt. Missing/invalid -> fallback default-param controller for that block.
"""
import sys, os, json, re
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
H63 = os.path.join(os.path.dirname(HERE), "h63-invmgmt-pilot")
sys.path.insert(0, os.path.join(H63, "deps")); sys.path.insert(0, os.path.join(H63, "ref"))
from gym_invmgmt import CoreEnv
from agents.llm_policy_agent import LLMPolicyAgent
from agents.heuristic_utils import BaseHeuristicAgent

KW = dict(scenario="network", demand_config={"type": "combined_chaos", "effects": ["trend", "seasonal", "shock"], "base_mu": 20, "use_goodwill": False}, num_periods=30, backlog=False)
DEFAULT = {"demand_multiplier": 1.0, "safety_z": 1.0, "order_cap_fraction": 0.35, "retail_multiplier": 1.0, "distribution_multiplier": 0.8, "factory_multiplier": 0.6}


def parse_block(txt):
    m = re.search(r"\{.*\}", txt, re.DOTALL)
    if not m: return None, "no json"
    try: data = json.loads(m.group(0))
    except Exception as e: return None, "json error %r" % e
    orders = data.get("orders")
    if not isinstance(orders, list) or len(orders) != 5: return None, "orders not 5 rows"
    out = []
    for row in orders:
        if not isinstance(row, list) or len(row) != 11: return None, "row not 11"
        if not all(isinstance(x, (int, float)) and not isinstance(x, bool) and np.isfinite(x) for x in row): return None, "non-numeric"
        out.append([float(x) for x in row])
    return out, "ok"


def make_param_agent(env):
    a = object.__new__(LLMPolicyAgent)
    BaseHeuristicAgent.__init__(a, env, is_blind=True)
    a.policy_params = dict(DEFAULT); a.total_queries = 1; a.parse_failures = 0
    return a


def replay(seed, upto_t):
    ansdir = os.path.join(HERE, "answers", "seed%d" % seed)
    env = CoreEnv(**KW); obs, _ = env.reset(seed=seed)
    pa = make_param_agent(env)
    hi = np.asarray(env.action_space.high, dtype=float); lo = np.asarray(env.action_space.low, dtype=float)
    log = []
    t = 0
    while t < upto_t:
        b = t // 5
        path = os.path.join(ansdir, "block%02d.txt" % b)
        orders, note = None, "missing"
        if os.path.exists(path):
            orders, note = parse_block(open(path, encoding="utf-8-sig").read())
        if orders is None:
            for _ in range(5):
                if t >= 30: break
                a = pa.get_action(obs, t); obs, r, term, trunc, info = env.step(a); log.append({"t": t, "src": "fallback", "note": note, "reward": float(r), "action_sum": float(np.sum(a))}); t += 1
        else:
            clipped = np.clip(np.array(orders), lo, hi)
            for k in range(5):
                if t >= 30: break
                a = clipped[k]; obs, r, term, trunc, info = env.step(a); log.append({"t": t, "src": "llm", "note": note, "reward": float(r), "action_sum": float(np.sum(a))}); t += 1
        if t >= upto_t: break
    packet = {
        "current_period_t": upto_t,
        "periods_remaining": 30 - upto_t,
        "realized_total_demand_last_up_to_5": [float(x) for x in np.sum(env.D[max(0, upto_t-5):upto_t], axis=1)] if upto_t > 0 else [],
        "per_period_reward_last_up_to_5": [round(x["reward"], 2) for x in log[-5:]],
        "cumulative_reward_so_far": round(float(np.sum(env.P[:upto_t, :])), 2),
        "cumulative_unmet_demand_so_far": round(float(np.sum(env.U[:upto_t, :])), 2) if upto_t > 0 else 0.0,
        "on_hand_by_node_1to6": {str(i): round(float(env.X[upto_t, i]), 1) for i in range(1, 7)},
        "in_transit_by_link_0to10": [round(float(x), 1) for x in env.Y[upto_t, :11]],
        "unmet_last_period": round(float(np.sum(env.U[upto_t-1])), 2) if upto_t > 0 else 0.0,
    }
    return packet, log, env


if __name__ == "__main__":
    seed = int(sys.argv[1]); t = int(sys.argv[2])
    packet, log, env = replay(seed, t)
    os.makedirs(os.path.join(HERE, "states"), exist_ok=True)
    if t == 30:
        srcs = [x["src"] for x in log]
        summary = {"seed": seed, "total_profit": float(np.sum(env.P[:env.period, :])), "cumulative_unmet": float(np.sum(env.U[:env.period, :])),
                   "n_steps": len(log), "n_llm_steps": srcs.count("llm"), "n_fallback_steps": srcs.count("fallback"), "rewards": [x["reward"] for x in log], "log": log}
        out = os.path.join(HERE, "states", "seed%d_final.json" % seed)
        json.dump(summary, open(out, "w", encoding="utf-8"), indent=2)
        print(json.dumps({k: v for k, v in summary.items() if k not in ("rewards", "log")}))
    else:
        out = os.path.join(HERE, "states", "seed%d_t%02d.json" % (seed, t))
        json.dump(packet, open(out, "w", encoding="utf-8"), indent=2)
        print(json.dumps(packet, ensure_ascii=False))
