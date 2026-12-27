"""H64 block-planner helper: replay decided blocks from scratch and print the state packet at block start.

Usage:
  python state_at.py <t>            # print packet JSON for block start t (t in 0,5,...,25)
Reads answers/blockNN.json already collected (each {"orders":[[...11...] x5]}), text allowed; parse first {...}.
If a block answer missing/invalid -> fallback to default-param base-stock controller for that block.
Writes state_t{t}.json next to this file too.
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
SEED = 42
DEFAULT = {"demand_multiplier": 1.0, "safety_z": 1.0, "order_cap_fraction": 0.35, "retail_multiplier": 1.0, "distribution_multiplier": 0.8, "factory_multiplier": 0.6}
ANS = os.path.join(HERE, "answers")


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


def replay(upto_t):
    env = CoreEnv(**KW); obs, _ = env.reset(seed=SEED)
    pa = make_param_agent(env)
    hi = np.asarray(env.action_space.high, dtype=float); lo = np.asarray(env.action_space.low, dtype=float)
    log = []
    t = 0
    while t < upto_t:
        b = t // 5
        path = os.path.join(ANS, "block%02d.txt" % b)
        orders, note, raw = None, "missing", None
        if os.path.exists(path):
            raw = open(path, encoding="utf-8-sig").read()
            orders, note = parse_block(raw)
        if orders is None:
            # fallback default-param controller for this block
            for _ in range(5):
                a = pa.get_action(obs, t); obs, r, term, trunc, info = env.step(a); log.append((t, "fallback", note, float(r))); t += 1
        else:
            clipped = np.clip(np.array(orders), lo, hi)
            for k in range(5):
                a = clipped[k]; obs, r, term, trunc, info = env.step(a); log.append((t, "llm", note, float(r))); t += 1
        if t >= upto_t: break
    # state packet at t=upto_t (if upto_t==30, final)
    packet = {
        "current_period_t": upto_t,
        "periods_remaining": 30 - upto_t,
        "realized_total_demand_last_up_to_5": [float(x) for x in np.sum(env.D[max(0, upto_t-5):upto_t], axis=1)] if upto_t > 0 else [],
        "per_period_reward_last_up_to_5": [round(x[3], 2) for x in log[-5:]],
        "cumulative_reward_so_far": round(float(np.sum(env.P[:upto_t, :])), 2),
        "cumulative_unmet_demand_so_far": round(float(np.sum(env.U[:upto_t, :])), 2) if upto_t > 0 else 0.0,
        "on_hand_by_node_1to6": {str(i): round(float(env.X[upto_t, i]), 1) for i in range(1, 7)},
        "in_transit_by_link_0to10": [round(float(x), 1) for x in env.Y[upto_t, :11]],
        "unmet_last_period": round(float(np.sum(env.U[upto_t-1])), 2) if upto_t > 0 else 0.0,
    }
    return packet, log, env


if __name__ == "__main__":
    t = int(sys.argv[1]) if len(sys.argv) > 1 else 0
    packet, log, env = replay(t)
    if t == 30:
        summary = {"total_profit": float(np.sum(env.P[:env.period, :])), "cumulative_unmet": float(np.sum(env.U[:env.period, :])),
                   "blocks_logged": log}
        out = summary
        with open(os.path.join(HERE, "replay_final.json"), "w", encoding="utf-8") as f: json.dump(out, f, indent=2)
        print(json.dumps(summary)[:2000])
    else:
        with open(os.path.join(HERE, "state_t%02d.json" % t), "w", encoding="utf-8") as f: json.dump(packet, f, indent=2)
        print(json.dumps(packet, ensure_ascii=False))
