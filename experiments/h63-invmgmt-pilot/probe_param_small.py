import sys, os, time
base = os.path.abspath("research-temporal-sandbox/experiments/h63-invmgmt-pilot")
sys.path.insert(0, os.path.join(base, "deps")); sys.path.insert(0, os.path.join(base, "ref"))
import numpy as np
from gym_invmgmt import CoreEnv
from agents.ss_policy_heuristic_agent import SSPolicyHeuristicAgent
from agents.llm_policy_agent import LLMPolicyAgent
from agents.heuristic_utils import BaseHeuristicAgent
KW = dict(scenario="network", demand_config={"type":"combined_chaos","effects":["trend","seasonal","shock"],"base_mu":20,"use_goodwill":False}, num_periods=30, backlog=False)
def make_param_agent(env, params):
    a = object.__new__(LLMPolicyAgent); BaseHeuristicAgent.__init__(a, env, is_blind=True)
    a.policy_params = dict(params); a.total_queries = 1; a.parse_failures = 0; return a
def run(seed=42, switch_t=0, params=None, agent=None):
    env = CoreEnv(**KW); obs,_ = env.reset(seed=seed)
    A = agent if agent is not None else SSPolicyHeuristicAgent(env, is_blind=True)
    pa = make_param_agent(env, params) if params else None
    done=False; t=0
    while not done:
        a = pa.get_action(obs,t) if (pa is not None and t>=switch_t) else A.get_action(obs,t)
        obs, r, term, trunc, info = env.step(a); done=term or trunc; t+=1
    return float(np.sum(env.P[:env.period,:]))
DEFAULT = {"demand_multiplier":1.0,"safety_z":1.0,"order_cap_fraction":0.35,"retail_multiplier":1.0,"distribution_multiplier":0.8,"factory_multiplier":0.6}
t0=time.perf_counter()
print("sS all seed42:", run(42, 0, None, None))
print("default param all episodes:", run(42, 0, DEFAULT))
print("default param from t=16:", run(42, 16, DEFAULT))
combos = {
 "hi_all": dict(demand_multiplier=1.5,safety_z=2.0,order_cap_fraction=1.0,retail_multiplier=2.0,distribution_multiplier=1.6,factory_multiplier=1.5),
 "hi_dm": dict(demand_multiplier=2.0,safety_z=1.0,order_cap_fraction=0.6,retail_multiplier=1.0,distribution_multiplier=0.8,factory_multiplier=0.6),
 "hi_cap": dict(demand_multiplier=1.0,safety_z=1.0,order_cap_fraction=1.0,retail_multiplier=1.0,distribution_multiplier=0.8,factory_multiplier=0.6),
 "hi_z": dict(demand_multiplier=1.0,safety_z=3.0,order_cap_fraction=0.6,retail_multiplier=1.0,distribution_multiplier=0.8,factory_multiplier=0.6),
 "mod_up": dict(demand_multiplier=1.2,safety_z=1.5,order_cap_fraction=0.6,retail_multiplier=1.2,distribution_multiplier=1.0,factory_multiplier=0.8),
 "low": dict(demand_multiplier=0.7,safety_z=0.5,order_cap_fraction=0.2,retail_multiplier=0.6,distribution_multiplier=0.4,factory_multiplier=0.3),
}
for name,p in combos.items():
    print(f"{name:8s} all={run(42,0,p):8.2f} from16={run(42,16,p):8.2f}")
print("elapsed", round(time.perf_counter()-t0,2))
