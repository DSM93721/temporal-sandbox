"""H67 clean-monitor wake pilot helper.

Usage: python wake2_state.py <seed> <t> [--probe]
Monitor (pre-registered): for t>=1, m_t = mean(D[max(0,t-5)..t-1]); alarm if D_t >= 45 and D_t >= 1.5*m_t.
Only the FIRST alarm triggers one wake block (5 periods starting s = t_alarm+1); then B* continues.
For --probe: prints D, all alarms, first_alarm/wake_start for the seed and writes monitor_probe.json.
Otherwise: replays to t with saved answers/seed<seed>/start<s>.txt applied inside the wake block, prints state packet at t.
t=30 prints final summary and writes states/seed<seed>_final.json.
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
TRAIN_SEEDS = [42, 123, 456, 789]
FRESH_SEEDS = [1011, 2022, 3033, 4044, 5055, 6066]


def make_param_agent(env):
    a = object.__new__(LLMPolicyAgent)
    BaseHeuristicAgent.__init__(a, env, is_blind=True)
    a.policy_params = dict(DEFAULT); a.total_queries = 1; a.parse_failures = 0
    return a


def rollout_baseline_D(seed):
    env = CoreEnv(**KW); obs, _ = env.reset(seed=seed); pa = make_param_agent(env)
    done = False; t = 0; D = []
    while not done:
        a = pa.get_action(obs, t); obs, r, term, trunc, info = env.step(a); D.append(float(np.sum(env.D[t]))); done = term or trunc; t += 1
    return D


def alarms_for(D):
    out = []
    for t in range(1, 30):
        m = float(np.mean(D[max(0, t - 5):t]))
        if D[t] >= 45 and D[t] >= 1.5 * m:
            out.append(t)
    return out, [round(float(np.mean(D[max(0, t - 5):t])), 3) if t >= 1 else None for t in range(1, 30)]


def schedule_for(seed):
    D = rollout_baseline_D(seed)
    al, _ = alarms_for(D)
    if not al: return []
    s = al[0] + 1
    return [s] if s < 30 else []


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


def replay(seed, upto_t):
    blocks = schedule_for(seed)
    env = CoreEnv(**KW); obs, _ = env.reset(seed=seed); pa = make_param_agent(env)
    hi = np.asarray(env.action_space.high, dtype=float); lo = np.asarray(env.action_space.low, dtype=float)
    log = []; t = 0
    while t < upto_t:
        if t in blocks:
            path = os.path.join(HERE, "answers", "seed%d" % seed, "start%02d.txt" % t)
            orders, note = None, "missing"
            if os.path.exists(path):
                orders, note = parse_block(open(path, encoding="utf-8-sig").read())
            if orders is None:
                for _ in range(5):
                    if t >= upto_t or t >= 30: break
                    a = pa.get_action(obs, t); obs, r, term, trunc, info = env.step(a); log.append({"t": t, "src": "fallback", "note": note, "reward": float(r)}); t += 1
            else:
                clipped = np.clip(np.array(orders), lo, hi)
                for k in range(5):
                    if t >= upto_t or t >= 30: break
                    a = clipped[k]; obs, r, term, trunc, info = env.step(a); log.append({"t": t, "src": "llm", "note": note, "reward": float(r)}); t += 1
        else:
            a = pa.get_action(obs, t); obs, r, term, trunc, info = env.step(a); log.append({"t": t, "src": "baseline", "note": "", "reward": float(r)}); t += 1
    packet = {
        "current_period_t": upto_t, "periods_remaining": 30 - upto_t,
        "realized_total_demand_last_up_to_5": [float(x) for x in np.sum(env.D[max(0, upto_t - 5):upto_t], axis=1)] if upto_t > 0 else [],
        "per_period_reward_last_up_to_5": [round(x["reward"], 2) for x in log[-5:]],
        "cumulative_reward_so_far": round(float(np.sum(env.P[:upto_t, :])), 2),
        "cumulative_unmet_demand_so_far": round(float(np.sum(env.U[:upto_t, :])), 2) if upto_t > 0 else 0.0,
        "on_hand_by_node_1to6": {str(i): round(float(env.X[upto_t, i]), 1) for i in range(1, 7)},
        "in_transit_by_link_0to10": [round(float(x), 1) for x in env.Y[upto_t, :11]],
        "unmet_last_period": round(float(np.sum(env.U[upto_t - 1])), 2) if upto_t > 0 else 0.0,
    }
    return packet, log, env, blocks, None


if __name__ == "__main__":
    if "--probe" in sys.argv:
        out = {}
        for seed in TRAIN_SEEDS + FRESH_SEEDS:
            D = rollout_baseline_D(seed)
            al, _ = alarms_for(D)
            out[str(seed)] = {"D": D, "alarms_all": al, "first_alarm": (al[0] if al else None), "wake_start": (al[0] + 1 if al else None), "train_or_fresh": "train" if seed in TRAIN_SEEDS else "fresh"}
            print(seed, "alarms", al, "first", (al[0] if al else None), "D14-D16", [round(x, 1) for x in D[14:17]])
        json.dump(out, open(os.path.join(HERE, "monitor_probe.json"), "w"), indent=2)
        sys.exit(0)
    seed = int(sys.argv[1]); t = int(sys.argv[2])
    packet, log, env, blocks, _ = replay(seed, t)
    os.makedirs(os.path.join(HERE, "states"), exist_ok=True)
    if t == 30:
        rewards = [x["reward"] for x in log]; srcs = [x["src"] for x in log]
        summary = {"seed": seed, "total_profit": float(np.sum(env.P[:env.period, :])), "cumulative_unmet": float(np.sum(env.U[:env.period, :])),
                   "n_steps": len(log), "n_llm_steps": srcs.count("llm"), "n_baseline_steps": srcs.count("baseline"), "n_fallback_steps": srcs.count("fallback"),
                   "wake_block_starts": blocks, "block_subtotals": {str(s): round(sum(rewards[s:s + 5]), 3) for s in blocks}, "rewards": rewards, "log": log}
        json.dump(summary, open(os.path.join(HERE, "states", "seed%d_final.json" % seed), "w", encoding="utf-8"), indent=2)
        print(json.dumps({k: v for k, v in summary.items() if k not in ("rewards", "log")}))
    else:
        json.dump(packet, open(os.path.join(HERE, "states", "seed%d_t%02d.json" % (seed, t)), "w", encoding="utf-8"), indent=2)
        print(json.dumps(packet, ensure_ascii=False))
