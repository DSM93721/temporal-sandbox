import sys, os, json
base = os.path.abspath("research-temporal-sandbox/experiments/h63-invmgmt-pilot")
sys.path.insert(0, os.path.join(base, "deps")); sys.path.insert(0, os.path.join(base, "ref"))
import numpy as np
from gym_invmgmt import CoreEnv
from agents.ss_policy_heuristic_agent import SSPolicyHeuristicAgent
KW = dict(scenario="network", demand_config={"type":"combined_chaos","effects":["trend","seasonal","shock"],"base_mu":20,"use_goodwill":False}, num_periods=30, backlog=False)
env = CoreEnv(**KW); obs,_=env.reset(seed=42)
net = env.network
print("nodes:", list(net.graph.nodes())[:20])
print("factory:", list(net.factory), "retail:", list(net.retail), "distrib:", list(net.distrib), "rawmat:", list(net.rawmat), "market:", list(net.market))
print("reorder_links:", list(net.reorder_links))
print("node attrs sample:", {n: {k: net.graph.nodes[n].get(k) for k in ['I0','h','o','v'] if k in net.graph.nodes[n]} for n in list(net.graph.nodes())[:12]})
print("edge attrs:")
for e in net.reorder_links:
    d=net.graph.edges[e]
    print("  ", e, {k: d.get(k) for k in ['L','p','K','g','b'] if k in d})
# roll sS to capture observable trajectory
agent = SSPolicyHeuristicAgent(env, is_blind=True); env=CoreEnv(**KW); obs,_=env.reset(seed=42); agent=SSPolicyHeuristicAgent(env,is_blind=True)
done=False; t=0; rows=[]
while not done:
    a=agent.get_action(obs,t); obs,r,term,trunc,info=env.step(a); done=term or trunc
    rows.append(dict(t=t, D=float(np.sum(env.D[t])), reward=round(float(r),2), unmet=float(np.sum(env.U[t])), inv=info.get('total_inventory')))
    t+=1
print(json.dumps(rows))
