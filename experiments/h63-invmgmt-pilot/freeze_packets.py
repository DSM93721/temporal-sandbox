import sys, os, json
base = os.path.abspath("research-temporal-sandbox/experiments/h63-invmgmt-pilot")
sys.path.insert(0, os.path.join(base, "deps")); sys.path.insert(0, os.path.join(base, "ref"))
import numpy as np
from gym_invmgmt import CoreEnv
from agents.ss_policy_heuristic_agent import SSPolicyHeuristicAgent
KW = dict(scenario="network", demand_config={"type":"combined_chaos","effects":["trend","seasonal","shock"],"base_mu":20,"use_goodwill":False}, num_periods=30, backlog=False)
env = CoreEnv(**KW); obs,_=env.reset(seed=42); agent=SSPolicyHeuristicAgent(env,is_blind=True)
done=False; t=0; rows=[]
while not done:
    a=agent.get_action(obs,t); obs,r,term,trunc,info=env.step(a); done=term or trunc
    rows.append(dict(t=t, D=float(np.sum(env.D[t])), reward=float(r), unmet=float(np.sum(env.U[t])), inv_total=float(info.get("total_inventory"))))
    t+=1
D=[r["D"] for r in rows]
alarms=[i for i in range(1,30) if D[i] >= 1.8*D[i-1]]
print("alarms (t):", alarms)
# cumulative through t=15
r16=rows[:16]
cum_reward=float(sum(r["reward"] for r in r16)); cum_unmet=float(sum(r["unmet"] for r in r16)); cum_d=float(sum(r["D"] for r in r16))
packet = {
 "period": 16, "periods_remaining_including_current": 14,
 "alarm_reason": "realized total market demand jumped: D_15=%.1f vs D_14=%.1f (%.2fx >= 1.8x threshold)" % (D[15], D[14], D[15]/D[14]),
 "demand_history_total_realized_last_10": D[6:16],
 "recent_period_rewards_0_to_15": [round(r["reward"],2) for r in r16],
 "cumulative_reward_0_to_15": round(cum_reward,2),
 "cumulative_unmet_demand_0_to15": round(cum_unmet,2),
 "on_hand_inventory_total_end_of_period_15": round(rows[15]["inv_total"],2),
 "trailing_5_mean_before_jump_periods_10_14": round(float(np.mean(D[10:15])),2),
}
json.dump(packet, open(os.path.join(base,"packet_L1_wake.json"),"w"), indent=2)
json.dump({"scenario_key":"A_Core|base|trend+seasonal+shock|GW:False|BL:False|MARL:False","seed":42,"D":D,"alarms_t":alarms,"rows":rows}, open(os.path.join(base,"rollout_sS_seed42.json"),"w"), indent=2)
print(json.dumps(packet, indent=2))
