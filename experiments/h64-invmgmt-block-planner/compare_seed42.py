import csv, os
base="research-temporal-sandbox/experiments/h63-invmgmt-pilot/ref/"
key="A_Core|base|trend+seasonal+shock|GW:False|BL:False|MARL:False"
for fn in ["bench_PPO-MLP.csv","bench_MSSP-I.csv","bench_PPO-Transformer.csv","bench_ST-PPO.csv","bench_SAC-B.csv","bench_EchelonApprox.csv","bench_SAC.csv"]:
    p=base+fn
    if not os.path.exists(p): continue
    rows=list(csv.DictReader(open(p,newline="",encoding="utf-8-sig")))
    r=next((x for x in rows if x["ScenarioKey"]==key and str(x["Seed"])=="42"), None)
    if r: print(f"{fn:32s} seed42 profit {float(r['Profit']):9.2f}  fill {float(r.get('FillRate','nan')):.3f}")
print("ours (LLM block planner, 277,382 tokens, ~9.4min active) seed42 1727.01")
