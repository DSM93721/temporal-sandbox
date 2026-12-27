import sys, os, json, re
HERE=os.path.abspath("research-temporal-sandbox/experiments/h66-invmgmt-wake")
sys.path.insert(0, HERE)
import wake_state as ws
import numpy as np
seeds=[42,123,456,789]
det=json.load(open("research-temporal-sandbox/experiments/h65-invmgmt-multiseed/baselines_deterministic.json"))
oracle={42:2039.41,123:2028.388,456:2037.629,789:1990.442}
P={42:1727.01,123:1741.863,456:1587.226,789:1661.529}
detB={42:det["42"]["Bstar"],123:det["123"]["Bstar"],456:det["456"]["Bstar"],789:det["789"]["Bstar"]}
out={}
for seed in seeds:
    blocks=ws.schedule_for(seed)
    qdetail=[]; q1=True
    for s in blocks:
        txt=open(os.path.join(HERE,"answers","seed%d"%seed,"start%02d.txt"%s),encoding="utf-8-sig").read()
        o,note=ws.parse_block(txt)
        if o is None: q1=False; qdetail.append({"start":s,"note":note}); continue
        flat=[x for row in o for x in row]
        oob=sum(1 for x in flat if x<0 or x>3100)
        if oob: q1=False
        qdetail.append({"start":s,"note":note,"rows":len(o),"min":min(flat),"max":max(flat),"out_of_bounds":oob,"sum":sum(flat)})
    packet,log,env,b=ws.replay(seed,30)
    rewards=[x["reward"] for x in log]; srcs=[x["src"] for x in log]
    profit=float(np.sum(env.P[:env.period,:]))
    B=detB[seed]
    out[str(seed)]={"wake_block_starts":blocks,"profit":profit,"Bstar":B,"oracle":oracle[seed],"periodic_LLM_P":P[seed],
        "gain_vs_Bstar_pct":round(100*(profit/B-1),3),"oracle_gap_pct":round(100*(1-profit/oracle[seed]),2),
        "beat_Bstar":bool(profit>B),"oracle":oracle[seed],
        "n_llm_steps":srcs.count("llm"),"n_baseline_steps":srcs.count("baseline"),"n_fallback_steps":srcs.count("fallback"),
        "q1_blocks":qdetail,"block_subtotals":{str(s):round(sum(rewards[s:s+5]),3) for s in blocks},
        "cumulative_trajectory": [[t, round(sum(rewards[:t+1]),2)] for t in range(30)]}
    print(seed, "blocks", blocks, "profit", round(profit,4), "B*", round(B,4), "gain%", out[str(seed)]["gain_vs_Bstar_pct"], "gap%", out[str(seed)]["oracle_gap_pct"], "llm_steps", srcs.count("llm"), "fallback", srcs.count("fallback"), "subtotals", out[str(seed)]["block_subtotals"])
gains=[out[str(s)]["gain_vs_Bstar_pct"] for s in seeds]
out["overall"]={"n_beat_Bstar":sum(1 for s in seeds if out[str(s)]["beat_Bstar"]),"n_seeds":4,"mean_gain_pct":round(sum(gains)/4,3),"median_gain_pct":round((sorted(gains)[1]+sorted(gains)[2])/2,3),"Q2_pass":bool(sum(1 for s in seeds if out[str(s)]["beat_Bstar"])>=3 and sum(gains)/4>=1.0)}
json.dump(out, open(os.path.join(HERE,"results_h66.json"),"w",encoding="utf-8"), indent=2)
print("overall", out["overall"])
print("W vs P periodic:", {s:(round(out[str(s)]["profit"],2), P[s]) for s in seeds})
