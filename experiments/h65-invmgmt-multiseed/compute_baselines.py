import sys, os, json
H65 = os.path.abspath("research-temporal-sandbox/experiments/h65-invmgmt-multiseed")
H63 = os.path.join(os.path.dirname(H65), "h63-invmgmt-pilot")
sys.path.insert(0, os.path.join(H63, "deps")); sys.path.insert(0, os.path.join(H63, "ref"))
import numpy as np
from gym_invmgmt import CoreEnv
from agents.llm_policy_agent import LLMPolicyAgent
from agents.heuristic_utils import BaseHeuristicAgent
from agents.ss_policy_heuristic_agent import SSPolicyHeuristicAgent
KW = dict(scenario="network", demand_config={"type":"combined_chaos","effects":["trend","seasonal","shock"],"base_mu":20,"use_goodwill":False}, num_periods=30, backlog=False)
DEFAULT = {"demand_multiplier":1.0,"safety_z":1.0,"order_cap_fraction":0.35,"retail_multiplier":1.0,"distribution_multiplier":0.8,"factory_multiplier":0.6}
SEEDS=[42,123,456,789,1011,2022,3033,4044,5055,6066]
def make_param_agent(env):
    a=object.__new__(LLMPolicyAgent); BaseHeuristicAgent.__init__(a, env, is_blind=True); a.policy_params=dict(DEFAULT); a.total_queries=1; a.parse_failures=0; return a
def run(seed, kind):
    env=CoreEnv(**KW); obs,_=env.reset(seed=seed)
    if kind=="Bstar": ag=make_param_agent(env)
    else: ag=SSPolicyHeuristicAgent(env, is_blind=True)
    done=False; t=0
    while not done:
        a=ag.get_action(obs,t); obs,r,term,trunc,info=env.step(a); done=term or trunc; t+=1
    return float(np.sum(env.P[:env.period,:]))
out={}
for sd in SEEDS:
    out[str(sd)]={"Bstar":run(sd,"Bstar"),"sS":run(sd,"sS")}
    print(sd, "Bstar", round(out[str(sd)]["Bstar"],4), "sS", round(out[str(sd)]["sS"],4))
json.dump(out, open(os.path.join(H65,"baselines_deterministic.json"),"w"), indent=2)
