import sys, os, json, re
base = os.path.abspath("research-temporal-sandbox/experiments/h63-invmgmt-pilot")
sys.path.insert(0, os.path.join(base, "deps")); sys.path.insert(0, os.path.join(base, "ref"))
import numpy as np
from gym_invmgmt import CoreEnv
from agents.ss_policy_heuristic_agent import SSPolicyHeuristicAgent
from agents.llm_policy_agent import LLMPolicyAgent
from agents.heuristic_utils import BaseHeuristicAgent

KW = dict(scenario="network", demand_config={"type":"combined_chaos","effects":["trend","seasonal","shock"],"base_mu":20,"use_goodwill":False}, num_periods=30, backlog=False)
SEED = 42
BOUNDS = {"demand_multiplier":(0.5,2.0),"safety_z":(0.0,3.0),"order_cap_fraction":(0.05,1.0),"retail_multiplier":(0.2,2.0),"distribution_multiplier":(0.2,2.0),"factory_multiplier":(0.2,2.0)}
DEFAULT = {"demand_multiplier":1.0,"safety_z":1.0,"order_cap_fraction":0.35,"retail_multiplier":1.0,"distribution_multiplier":0.8,"factory_multiplier":0.6}
ORACLE = 2039.41
OFFICIAL_LLM_C = 1125.7477510118597
B_SS = 1466.609882852992
B_PARAM = 1553.6999051881614
B_STAR = max(B_SS, B_PARAM)

def parse_params(txt):
    m = re.search(r"\{.*\}", txt, re.DOTALL)
    if not m: return dict(DEFAULT), True, "no json"
    try: data = json.loads(m.group(0))
    except Exception as e: return dict(DEFAULT), True, "json error: %r" % e
    out = {}; fail = False
    for k,(lo,hi) in BOUNDS.items():
        v = data.get(k)
        if isinstance(v,(int,float)):
            if v < lo or v > hi: fail = True; v = min(max(float(v),lo),hi)
            out[k] = float(v)
        else:
            fail = True; out[k] = DEFAULT[k]
    return out, fail, "ok"

def make_param_agent(env, params):
    a = object.__new__(LLMPolicyAgent)
    BaseHeuristicAgent.__init__(a, env, is_blind=True)
    a.policy_params = dict(params); a.total_queries = 1; a.parse_failures = 0
    return a

def run(switch_t, params):
    env = CoreEnv(**KW); obs,_ = env.reset(seed=SEED)
    ss = SSPolicyHeuristicAgent(env, is_blind=True)
    pa = make_param_agent(env, params) if params is not None else None
    done=False; t=0; rewards=[]; actions=[]
    while not done:
        a = (pa.get_action(obs,t) if (pa is not None and t >= switch_t) else ss.get_action(obs,t))
        obs, r, term, trunc, info = env.step(a); done=term or trunc
        rewards.append(float(r)); actions.append(float(np.sum(a))); t += 1
    return float(np.sum(env.P[:env.period,:])), rewards

out = {}
for arm, switch_t, fn in [("L0",0,"L0-raw.txt"), ("L1",16,"L1-raw.txt")]:
    txt = open(os.path.join(base,"answers",fn), encoding="utf-8-sig").read()
    p, fail, why = parse_params(txt)
    prof, rewards = run(switch_t, p)
    out[arm] = {"params": p, "parse_failure": fail, "parse_note": why, "switch_t": switch_t, "profit": prof, "rewards": rewards}
p_ctrl, _ = run(16, DEFAULT)
out["L1_ctrl"] = {"params": DEFAULT, "switch_t": 16, "profit": p_ctrl}
out["baselines"] = {"sS_blind": B_SS, "param_default_all": B_PARAM, "B_star": B_STAR, "oracle": ORACLE, "official_LLM_Policy_C_qwen1.5B": OFFICIAL_LLM_C}
threshold = B_STAR * 1.01
q2 = (out["L1"]["profit"] >= threshold) and (out["L1"]["profit"] > out["L1_ctrl"]["profit"])
out["criteria"] = {"Q1_reproduction":"PASS (separate repro-evidence.json)", "Q2_threshold": threshold, "Q2_L1_profit": out["L1"]["profit"], "Q2_pass": bool(q2), "Q3_L0_profit": out["L0"]["profit"], "Q3_L0_ge_Bstar": out["L0"]["profit"] >= B_STAR, "Q3_L0_gt_official_qwen": out["L0"]["profit"] > OFFICIAL_LLM_C}
out["oracle_gap_pct"] = {k: round(100*(1-out[v]["profit"]/ORACLE),2) for k,v in [("L0","L0"),("L1","L1"),("L1_ctrl","L1_ctrl")]}
out["delta_vs_Bstar"] = {"L0": out["L0"]["profit"]-B_STAR, "L1": out["L1"]["profit"]-B_STAR, "L1_minus_L1ctrl": out["L1"]["profit"]-out["L1_ctrl"]["profit"]}
json.dump(out, open(os.path.join(base,"pilot-evidence.json"),"w",encoding="utf-8"), indent=2)
print(json.dumps({k:v for k,v in out.items() if k not in ("L0","L1")}, indent=2))
for arm in ("L0","L1"): print(arm, {k:v for k,v in out[arm].items() if k != "rewards"})
