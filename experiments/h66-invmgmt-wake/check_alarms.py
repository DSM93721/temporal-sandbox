import sys, os, json
H63 = os.path.abspath("research-temporal-sandbox/experiments/h63-invmgmt-pilot")
sys.path.insert(0, os.path.join(H63, "deps")); sys.path.insert(0, os.path.join(H63, "ref"))
import numpy as np
from gym_invmgmt import CoreEnv
from agents.llm_policy_agent import LLMPolicyAgent
from agents.heuristic_utils import BaseHeuristicAgent
KW = dict(scenario="network", demand_config={"type":"combined_chaos","effects":["trend","seasonal","shock"],"base_mu":20,"use_goodwill":False}, num_periods=30, backlog=False)
DEFAULT = {"demand_multiplier":1.0,"safety_z":1.0,"order_cap_fraction":0.35,"retail_multiplier":1.0,"distribution_multiplier":0.8,"factory_multiplier":0.6}
def make_agent(env):
    a=object.__new__(LLMPolicyAgent); BaseHeuristicAgent.__init__(a, env, is_blind=True); a.policy_params=dict(DEFAULT); a.total_queries=1; a.parse_failures=0; return a
out={}
for seed in [42,123,456,789]:
    env=CoreEnv(**KW); obs,_=env.reset(seed=seed); ag=make_agent(env); done=False; t=0; rewards=[]; D=[]
    while not done:
        a=ag.get_action(obs,t); obs,r,term,trunc,info=env.step(a); rewards.append(float(r)); D.append(float(np.sum(env.D[t]))); done=term or trunc; t+=1
    alarms=[i for i in range(1,30) if D[i] >= 1.8*D[i-1]]
    out[str(seed)]={"profit":float(np.sum(env.P[:env.period,:])),"alarms_t":alarms,"D":D,"rewards":rewards}
    print(seed, "profit", round(out[str(seed)]["profit"],3), "alarms", alarms, "D around 14-16", [round(x,1) for x in D[14:17]])
json.dump(out, open("research-temporal-sandbox/experiments/h66-invmgmt-wake/baseline_rollouts.json","w"), indent=2)
