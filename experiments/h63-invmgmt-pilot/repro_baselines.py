import sys, os, time, json
base = os.path.abspath("research-temporal-sandbox/experiments/h63-invmgmt-pilot")
sys.path.insert(0, os.path.join(base, "deps"))
sys.path.insert(0, os.path.join(base, "ref"))
import numpy as np
from gym_invmgmt import CoreEnv
from agents.ss_policy_heuristic_agent import SSPolicyHeuristicAgent
from agents.newsvendor_heuristic_agent import NewsvendorHeuristicAgent

SCEN = {
 "A_Core|base|trend+seasonal+shock|GW:False|BL:False|MARL:False": dict(scenario="network", demand_config={"type":"combined_chaos","effects":["trend","seasonal","shock"],"base_mu":20,"use_goodwill":False}, num_periods=30, backlog=False),
 "B_PaperReplication|base|stationary|GW:False|BL:False|MARL:False": dict(scenario="network", demand_config={"type":"stationary","base_mu":20,"use_goodwill":False}, num_periods=30, backlog=False),
}
PUB = {("A_Core|base|trend+seasonal+shock|GW:False|BL:False|MARL:False",42,"sS"):1466.609882852992,
       ("A_Core|base|trend+seasonal+shock|GW:False|BL:False|MARL:False",42,"Newsvendor"):1431.510873824372,
       ("B_PaperReplication|base|stationary|GW:False|BL:False|MARL:False",42,"sS"):757.5132070651588,
       ("B_PaperReplication|base|stationary|GW:False|BL:False|MARL:False",42,"Newsvendor"):778.6162198709312}
out = []
for sk, kw in SCEN.items():
    for cls_name, Agent in [("sS", SSPolicyHeuristicAgent), ("Newsvendor", NewsvendorHeuristicAgent)]:
        for seed in [42, 123]:
            env = CoreEnv(**kw)
            t0 = time.perf_counter()
            agent = Agent(env, is_blind=True)
            plan = time.perf_counter() - t0
            obs, _ = env.reset(seed=seed)
            done=False; t=0
            while not done:
                a = agent.get_action(obs, t)
                obs, r, term, trunc, info = env.step(a)
                done = term or trunc; t += 1
            T = env.period
            profit = float(np.sum(env.P[:T, :]))
            rec = dict(scenario=sk, policy=cls_name, seed=seed, profit=profit, steps=T, plan_sec=round(plan,4), replay_sec=round(time.perf_counter()-t0-plan,4), published=PUB.get((sk,seed,cls_name)), abs_diff=(abs(profit-PUB[(sk,seed,cls_name)]) if (sk,seed,cls_name) in PUB else None))
            out.append(rec); print(json.dumps(rec))
json.dump(out, open(os.path.join(base,"repro-evidence.json"),"w",encoding="utf-8"), indent=2)
