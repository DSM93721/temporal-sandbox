import sys, os, json
HERE=os.path.abspath("research-temporal-sandbox/experiments/h67-invmgmt-wake-clean")
sys.path.insert(0, HERE)
import wake2_state as w
H65="research-temporal-sandbox/experiments/h65-invmgmt-multiseed"
det=json.load(open(os.path.join(H65,"baselines_deterministic.json")))
oracle={1011:2084.88,2022:2073.55,3033:2063.37,4044:2173.62,5055:2121.22,6066:2059.88}
strong={1011:{"PPO_MLP":1923.32,"PPO_Transformer":1928.84,"ST_PPO":1922.89,"MSSP_I":2035.01,"SAC_B":1671.27,"EchelonApprox":1593.25,"LLM_Policy_C":1219.19},
2022:{"PPO_MLP":1911.98,"PPO_Transformer":1916.51,"ST_PPO":1910.56,"MSSP_I":2052.65,"SAC_B":1660.82,"EchelonApprox":1519.88,"LLM_Policy_C":1156.66},
3033:{"PPO_MLP":1901.07,"PPO_Transformer":1905.82,"ST_PPO":1899.87,"MSSP_I":2051.72,"SAC_B":1646.96,"EchelonApprox":1613.44,"LLM_Policy_C":1180.55},
4044:{"PPO_MLP":1994.60,"PPO_Transformer":2024.39,"ST_PPO":2018.44,"MSSP_I":2023.94,"SAC_B":1772.98,"EchelonApprox":1501.74,"LLM_Policy_C":1158.75},
5055:{"PPO_MLP":1961.65,"PPO_Transformer":1967.11,"ST_PPO":1961.16,"MSSP_I":2057.25,"SAC_B":1708.40,"EchelonApprox":1564.16,"LLM_Policy_C":1176.29},
6066:{"PPO_MLP":1895.30,"PPO_Transformer":1900.05,"ST_PPO":1894.10,"MSSP_I":2041.01,"SAC_B":1640.92,"EchelonApprox":1595.01,"LLM_Policy_C":1167.22}}
prob=json.load(open(os.path.join(HERE,"monitor_probe.json")))
seeds=[1011,2022,3033,4044,5055,6066]
out={}
for seed in seeds:
    fin=json.load(open(os.path.join(HERE,"states","seed%d_final.json"%seed)))
    profit=fin["total_profit"]; B=det[str(seed)]["Bstar"]; blocks=fin["wake_block_starts"]
    q1=True; det_blocks=[]
    for s in blocks:
        path=os.path.join(HERE,"answers","seed%d"%seed,"start%02d.txt"%s)
        o,note=w.parse_block(open(path,encoding="utf-8-sig").read())
        if o is None: q1=False; det_blocks.append({"start":s,"note":note}); continue
        flat=[x for row in o for x in row]; oob=sum(1 for x in flat if x<0 or x>3100)
        if oob: q1=False
        det_blocks.append({"start":s,"note":note,"n_rows":len(o),"min":min(flat),"max":max(flat),"out_of_bounds":oob,"sum":sum(flat)})
    out[str(seed)]={"profit":profit,"Bstar":B,"oracle":oracle[seed],"gain_pct":round(100*(profit/B-1),3),"oracle_gap_pct":round(100*(1-profit/oracle[seed]),2),"beat_Bstar":bool(profit>B),
        "alarms_all":prob[str(seed)]["alarms_all"],"first_alarm":prob[str(seed)]["first_alarm"],"wake_block_starts":blocks,
        "n_llm_steps":fin["n_llm_steps"],"n_baseline_steps":fin["n_baseline_steps"],"n_fallback_steps":fin["n_fallback_steps"],"block_subtotals":fin["block_subtotals"],"q1_blocks":det_blocks,"strong":strong[seed]}
    print(seed,"W",round(profit,3),"B*",B,"gain%",out[str(seed)]["gain_pct"],"gap%",out[str(seed)]["oracle_gap_pct"],"beat",out[str(seed)]["beat_Bstar"],"alarm",out[str(seed)]["alarms_all"],"s",blocks,"fallback",fin["n_fallback_steps"],"q1",q1)
gains=[out[str(s)]["gain_pct"] for s in seeds]; nb=sum(1 for s in seeds if out[str(s)]["beat_Bstar"])
out["overall"]={"n_beat":nb,"n_seeds":6,"mean_gain_pct":round(sum(gains)/6,3),"median_gain_pct":round((sorted(gains)[2]+sorted(gains)[3])/2,3),"Q2_pass":bool(nb>=4 and sum(gains)/6>=1.0),"gains":gains}
json.dump(out,open(os.path.join(HERE,"results_h67.json"),"w",encoding="utf-8"),indent=2)
print("overall",out["overall"])
