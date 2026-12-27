import sys, os
base = os.path.abspath("research-temporal-sandbox/experiments/h63-invmgmt-pilot")
sys.path.insert(0, os.path.join(base, "deps")); sys.path.insert(0, os.path.join(base, "ref"))
import numpy as np
from gym_invmgmt import CoreEnv
from agents.llm_policy_agent import LLMPolicyAgent
from agents.heuristic_utils import BaseHeuristicAgent
KW = dict(scenario="network", demand_config={"type":"combined_chaos","effects":["trend","seasonal","shock"],"base_mu":20,"use_goodwill":False}, num_periods=30, backlog=False)
env=CoreEnv(**KW); obs,info=env.reset(seed=42)
print("obs shape", np.shape(obs), "action high", env.action_space.high[:3], "low", env.action_space.low[:3])
print("X shape", np.shape(env.X), "Y shape", np.shape(env.Y), "D shape", np.shape(env.D), "U shape", getattr(env,'U',None).shape if hasattr(env,'U') else None, "P shape", np.shape(env.P), "S shape", np.shape(env.S))
print("network maps:", env.network.node_map)
print("reorder_links:", env.network.reorder_links)
print("X[0]:", np.round(env.X[0],1)); print("Y[0]:", np.round(env.Y[0],1))
DEFAULT = {"demand_multiplier":1.0,"safety_z":1.0,"order_cap_fraction":0.35,"retail_multiplier":1.0,"distribution_multiplier":0.8,"factory_multiplier":0.6}
a=object.__new__(LLMPolicyAgent); BaseHeuristicAgent.__init__(a, env, is_blind=True); a.policy_params=DEFAULT
act=a.get_action(obs,0); print("default param action t0:", np.round(act,1), "sum", round(float(act.sum()),1))
for t in range(3):
    obs,r,term,trunc,info=env.step(a.get_action(obs,t))
print("after 3 steps: period", env.period, "X[3]:", np.round(env.X[3],1), "Y[3]:", np.round(env.Y[3],1), "D[0:3]:", env.D[:3,0], "U[0:3]:", np.round(env.U[:3],2))
print("info keys", info.keys(), {k:info[k] for k in info if k in ('total_inventory','total_backlog','step_reward','period')})
print("reward sum", float(np.sum(env.P[:env.period,:])))
