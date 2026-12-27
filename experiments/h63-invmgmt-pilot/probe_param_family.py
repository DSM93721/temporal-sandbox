import sys, os, time, json, itertools
base = os.path.abspath("research-temporal-sandbox/experiments/h63-invmgmt-pilot")
sys.path.insert(0, os.path.join(base, "deps")); sys.path.insert(0, os.path.join(base, "ref"))
import numpy as np
from gym_invmgmt import CoreEnv
from agents.ss_policy_heuristic_agent import SSPolicyHeuristicAgent
from agents.llm_policy_agent import LLMPolicyAgent
from agents.heuristic_utils import BaseHeuristicAgent

KW = dict(scenario="network", demand_config={"type":"combined_chaos","effects":["trend","seasonal","shock"],"base_mu":20,"use_goodwill":False}, num_periods=30, backlog=False)
DEFAULT = {"demand_multiplier":1.0,"safety_z":1.0,"order_cap_fraction":0.35,"retail_multiplier":1.0,"distribution_multiplier":0.8,"factory_multiplier":0.6}

def make_param_agent(env, params):
    a = object.__new__(LLMPolicyAgent)
    BaseHeuristicAgent.__init__(a, env, is_blind=True)
    a.policy_params = dict(params); a.total_queries = 1; a.parse_failures = 0
    return a

def run_param(params, seed=42, switch_t=0):
    """sS blind for t<switch_t, then param base-stock controller (LLMPolicy get_action)"""
    env = CoreEnv(**KW); env.reset(seed=seed)
    ss = SSPolicyHeuristicAgent(env, is_blind=True)
    pa = None
    if switch_t == 0:
        pa = make_param_agent(env, params)
    done=False; t=0; obs = env._get_obs() if hasattr(env,'_get_obs') else None
    # need proper obs: reset again returns obs
    env = CoreEnv(**KW); obs,_ = env.reset(seed=seed); ss = SSPolicyHeuristicAgent(env, is_blind=True)
    if switch_t == 0: pa = make_param_agent(env, params)
    while not done:
        if t < switch_t: a = ss.get_action(obs, t)
        else:
            if pa is None: pa = make_param_agent(env, params)
            a = pa.get_action(obs, t)
        obs, r, term, trunc, info = env.step(a); done = term or trunc; t += 1
    return float(np.sum(env.P[:env.period,:]))

t0=time.perf_counter()
print("default params all episode:", run_param(DEFAULT, 42, 0), "sS all:", run_param(DEFAULT,42,99))
print("default params from t=16:", run_param(DEFAULT, 42, 16))
# probe combos
best=(None,-1e9)
for dm, z, cap, rm, di, fa in itertools.product([0.8,1.0,1.2,1.5,2.0],[0.0,1.0,2.0,3.0],[0.2,0.35,0.6,1.0],[0.6,1.0,1.4,2.0],[0.4,0.8,1.2,1.6],[0.3,0.6,1.0,1.5]):
    p=dict(demand_multiplier=dm,safety_z=z,order_cap_fraction=cap,retail_multiplier=rm,distribution_multiplier=di,factory_multiplier=fa)
    v=run_param(p,42,0)
    if v>best[1]: best=(p,v)
print("grid best (all-episode param family):", best[1], best[0], "elapsed", round(time.perf_counter()-t0,1))
# best-switch from t=16 using same list quickly
best2=(None,-1e9)
for dm, z, cap, rm, di, fa in itertools.product([0.8,1.0,1.2,1.5,2.0],[0.0,1.0,2.0,3.0],[0.2,0.35,0.6,1.0],[0.6,1.0,1.4,2.0],[0.4,0.8,1.2,1.6],[0.3,0.6,1.0,1.5]):
    p=dict(demand_multiplier=dm,safety_z=z,order_cap_fraction=cap,retail_multiplier=rm,distribution_multiplier=di,factory_multiplier=fa)
    v=run_param(p,42,16)
    if v>best2[1]: best2=(p,v)
print("grid best (param from t=16 after sS):", best2[1], best2[0], "elapsed", round(time.perf_counter()-t0,1))
