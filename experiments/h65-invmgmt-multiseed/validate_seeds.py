import sys, os, json, re
HERE = os.path.abspath("research-temporal-sandbox/experiments/h65-invmgmt-multiseed")
sys.path.insert(0, HERE)
import state_at_seed as ss
import numpy as np

seeds=[123,456,789]
det=json.load(open(os.path.join(HERE,"baselines_deterministic.json")))
oracle={123:2028.388,456:2037.629,789:1990.442}
strong={123:{"PPO_MLP":1859.21,"PPO_Transformer":1864.60,"ST_PPO":1858.65,"MSSP_I":1994.85,"SAC_B":1604.21,"EchelonApprox":1538.21,"LLM_Policy_C":1110.93},
        456:{"PPO_MLP":1874.66,"PPO_Transformer":1880.61,"ST_PPO":1874.66,"MSSP_I":2016.06,"SAC_B":1623.17,"EchelonApprox":1618.34,"LLM_Policy_C":1102.13},
        789:{"PPO_MLP":1819.23,"PPO_Transformer":1824.98,"ST_PPO":1819.03,"MSSP_I":1983.54,"SAC_B":1564.33,"EchelonApprox":1526.15,"LLM_Policy_C":1081.42}}
out={}
for seed in seeds:
    bdir=os.path.join(HERE,"answers","seed%d"%seed)
    blocks=[]; q1=True; detail=[]
    for b in range(6):
        txt=open(os.path.join(bdir,"block%02d.txt"%b),encoding="utf-8-sig").read()
        o,note=ss.parse_block(txt)
        if o is None: q1=False; detail.append({"block":b,"note":note}); continue
        flat=[x for row in o for x in row]
        oob=sum(1 for x in flat if x<0 or x>3100)
        if oob: q1=False
        detail.append({"block":b,"note":note,"min":min(flat),"max":max(flat),"out_of_bounds":oob,"sum":sum(flat)})
        blocks.append(o)
    packet,log,env=ss.replay(seed,30)
    rewards=[x["reward"] for x in log]
    profit=float(np.sum(env.P[:env.period,:]))
    srcs=[x["src"] for x in log]
    B=det[str(seed)]["Bstar"]; thr=B*1.01
    out[str(seed)]={"profit":profit,"Bstar":B,"threshold":thr,"pass":bool(profit>=thr),"gain_pct":round(100*(profit/B-1),3),"oracle":oracle[seed],"oracle_gap_pct":round(100*(1-profit/oracle[seed]),2),"strong":strong[seed],
       "n_steps":len(log),"n_llm_steps":srcs.count("llm"),"n_fallback_steps":srcs.count("fallback"),"q1_blocks":detail,
       "block_subtotals":[round(sum(rewards[5*b:5*b+5]),2) for b in range(6)],"block_cumulative":[round(sum(rewards[:5*(b+1)]),2) for b in range(6)]}
    print(seed, "profit", profit, "B*", B, "thr", thr, "PASS", profit>=thr, "gain%", round(100*(profit/B-1),3), "gap%", round(100*(1-profit/oracle[seed]),2), "fallback", srcs.count("fallback"))
npass=sum(1 for s in seeds if out[str(s)]["pass"])
out["overall"]={"n_pass":npass,"n_total":3,"Q2_pass":npass>=2,"mean_gain_pct":round(sum(out[str(s)]["gain_pct"] for s in seeds)/3,3),"median_gain_pct":round(sorted(out[str(s)]["gain_pct"] for s in seeds)[1],3)}
json.dump(out, open(os.path.join(HERE,"results_h65.json"),"w",encoding="utf-8"), indent=2)
print("overall", out["overall"])
