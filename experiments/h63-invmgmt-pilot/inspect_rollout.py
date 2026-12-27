import sys, os, inspect
base = os.path.abspath("research-temporal-sandbox/experiments/h63-invmgmt-pilot")
sys.path.insert(0, os.path.join(base, "deps")); sys.path.insert(0, os.path.join(base, "ref"))
import numpy as np
from gym_invmgmt import CoreEnv, demand_engine as de
from agents.ss_policy_heuristic_agent import SSPolicyHeuristicAgent
src = inspect.getsource(de).splitlines()
for i,l in enumerate(src):
    if "shock" in l.lower():
        print(i, l[:160])
print("==== roll out")
env = CoreEnv(scenario="network", demand_config={"type":"combined_chaos","effects":["trend","seasonal","shock"],"base_mu":20,"use_goodwill":False}, num_periods=30, backlog=False)
agent = SSPolicyHeuristicAgent(env, is_blind=True)
obs,_ = env.reset(seed=42); done=False; t=0
while not done:
    a = agent.get_action(obs, t)
    obs, r, term, trunc, info = env.step(a)
    D_t = float(np.sum(env.D[t])); P_t = float(np.sum(env.P[t]));
    print(f"t={t:2d} D={D_t:6.1f} reward={float(r):8.2f} Psum={P_t:8.2f} order_sum={float(np.sum(a)):7.1f} backlog={info.get('total_backlog')} inv={info.get('total_inventory')}")
    done = term or trunc; t += 1
print("total profit", float(np.sum(env.P[:env.period,:])))
