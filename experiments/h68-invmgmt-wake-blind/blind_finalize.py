"""H68 finalize: read answers/seed<k>.txt + plan.json, validate, replay with LLM block at wake_start, compute W vs B* and criteria."""
import os, sys, json, re
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
H64 = os.path.join(os.path.dirname(HERE), "h63-invmgmt-pilot")
sys.path.insert(0, os.path.join(H64, "deps")); sys.path.insert(0, os.path.join(H64, "ref"))
from gym_invmgmt import CoreEnv
from agents.llm_policy_agent import LLMPolicyAgent
from agents.heuristic_utils import BaseHeuristicAgent

KW = dict(scenario="network", demand_config={"type": "combined_chaos", "effects": ["trend", "seasonal", "shock"], "base_mu": 20, "use_goodwill": False}, num_periods=30, backlog=False)
DEFAULT = {"demand_multiplier": 1.0, "safety_z": 1.0, "order_cap_fraction": 0.35, "retail_multiplier": 1.0, "distribution_multiplier": 0.8, "factory_multiplier": 0.6}


def make_agent(env):
    a = object.__new__(LLMPolicyAgent)
    BaseHeuristicAgent.__init__(a, env, is_blind=True)
    a.policy_params = dict(DEFAULT); a.total_queries = 1; a.parse_failures = 0
    return a


def parse_orders(txt):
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


def replay(seed, s, orders):
    env = CoreEnv(**KW); obs, _ = env.reset(seed=seed); ag = make_agent(env)
    lo = np.asarray(env.action_space.low, dtype=float); hi = np.asarray(env.action_space.high, dtype=float)
    done = False; t = 0; rewards = []; srcs = []
    while not done:
        if s is not None and s <= t < s + 5:
            a = np.clip(np.array(orders[t - s], dtype=float), lo, hi); src = "llm"
        else:
            a = ag.get_action(obs, t); src = "baseline"
        obs, r, term, trunc, info = env.step(a); rewards.append(float(r)); srcs.append(src); done = term or trunc; t += 1
    return float(np.sum(env.P[:env.period, :])), rewards, srcs


if __name__ == "__main__":
    plan = json.load(open(os.path.join(HERE, "plan.json"), encoding="utf-8"))
    out = {}
    for seed in plan["seeds"]:
        rec = plan["results"][str(seed)]; B = rec["Bstar"]; s = rec.get("wake_start")
        entry = {"seed": seed, "Bstar": B, "first_alarm": rec.get("first_alarm"), "wake_start": s, "alarms": rec.get("alarms")}
        if s is None:
            entry.update({"profit": B, "gain_pct": 0.0, "beat_Bstar": False, "q1": True, "note": "no alarm; W=B*"})
        else:
            path = os.path.join(HERE, "answers", "seed%d.txt" % seed)
            if not os.path.exists(path):
                entry.update({"profit": None, "q1": False, "note": "missing answer file"})
            else:
                txt = open(path, encoding="utf-8-sig").read()
                orders, note = parse_orders(txt)
                if orders is None:
                    entry.update({"profit": None, "q1": False, "note": "parse failed: " + note})
                else:
                    flat = [x for row in orders for x in row]; oob = sum(1 for x in flat if x < 0 or x > 3100)
                    profit, rewards, srcs = replay(seed, s, orders)
                    entry.update({"profit": profit, "gain_pct": round(100 * (profit / B - 1), 3), "beat_Bstar": bool(profit > B), "q1": bool(oob == 0),
                                  "out_of_bounds": oob, "n_llm_steps": srcs.count("llm"), "n_baseline_steps": srcs.count("baseline"),
                                  "block_subtotal": round(sum(rewards[s:s + 5]), 3) if s is not None else None,
                                  "min": min(flat), "max": max(flat), "sum_orders": sum(flat)})
        out[str(seed)] = entry
        print(seed, {k: entry.get(k) for k in ["Bstar", "first_alarm", "wake_start", "profit", "gain_pct", "beat_Bstar", "q1", "out_of_bounds"]})
    valid = [out[str(s)] for s in plan["seeds"] if out[str(s)].get("profit") is not None]
    gains = [x["gain_pct"] for x in valid]; beat = sum(1 for x in valid if x["beat_Bstar"])
    overall = {"n_valid": len(valid), "n_beat": beat, "n_seeds": len(plan["seeds"]), "mean_gain_pct": round(sum(gains) / len(gains), 3) if gains else None,
               "median_gain_pct": round(float(np.median(gains)), 3) if gains else None, "Q1_pass": all(x["q1"] for x in out.values()),
               "Q2_pass": bool(beat >= 4 and gains and sum(gains) / len(gains) >= 1.0)}
    out["overall"] = overall
    json.dump(out, open(os.path.join(HERE, "results_h68.json"), "w", encoding="utf-8"), indent=2)
    print("overall", overall)
