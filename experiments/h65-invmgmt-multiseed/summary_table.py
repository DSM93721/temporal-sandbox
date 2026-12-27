import csv, json, os
H65="research-temporal-sandbox/experiments/h65-invmgmt-multiseed"; REF="research-temporal-sandbox/experiments/h63-invmgmt-pilot/ref/"
KEY="A_Core|base|trend+seasonal+shock|GW:False|BL:False|MARL:False"
def load(fn):
    p=REF+fn
    rows=list(csv.DictReader(open(p,newline="",encoding="utf-8-sig")))
    return {int(r["Seed"]): float(r["Profit"]) for r in rows if r["ScenarioKey"]==KEY}
cols={"Oracle":"bench_Oracle.csv","sS":"bench_s,S.csv","Newsvendor":"bench_Newsvendor.csv","PPO_MLP":"bench_PPO-MLP.csv","PPO_Transformer":"bench_PPO-Transformer.csv","ST_PPO":"bench_ST-PPO.csv","MSSP_I":"bench_MSSP-I.csv","SAC_B":"bench_SAC-B.csv","EchelonApprox":"bench_EchelonApprox.csv","LLM_Policy_C":"bench_LLM-Policy-C.csv"}
d={k:load(v) for k,v in cols.items()}
det=json.load(open(os.path.join(H65,"baselines_deterministic.json")))
seeds=[42,123,456,789,1011,2022,3033,4044,5055,6066]
hdr=["seed","Oracle","sS","Bstar","PPO_MLP","PPO_Transformer","ST_PPO","MSSP_I","SAC_B","EchelonApprox","LLM_Policy_C"]
print("\t".join(hdr))
for sd in seeds:
    row=[sd, round(d["Oracle"][sd],2), round(det[str(sd)]["sS"],2), round(det[str(sd)]["Bstar"],2), round(d["PPO_MLP"][sd],2), round(d["PPO_Transformer"][sd],2), round(d["ST_PPO"][sd],2), round(d["MSSP_I"][sd],2), round(d["SAC_B"][sd],2), round(d["EchelonApprox"][sd],2), round(d["LLM_Policy_C"][sd],2)]
    print("\t".join(map(str,row)))
print("Bstar mean", sum(det[str(s)]["Bstar"] for s in seeds)/10, "Oracle mean", sum(d["Oracle"][s] for s in seeds)/10, "PPO_MLP mean", sum(d["PPO_MLP"][s] for s in seeds)/10)
for sd in [123,456,789]:
    print(sd, "threshold B*×1.01 =", det[str(sd)]["Bstar"]*1.01, "Oracle", d["Oracle"][sd], "PPO_MLP", d["PPO_MLP"][sd], "PPO_Transformer", d["PPO_Transformer"][sd], "ST_PPO", d["ST_PPO"][sd], "MSSP_I", d["MSSP_I"][sd], "LLM_Policy_C", d["LLM_Policy_C"][sd], "SAC_B", d["SAC_B"][sd], "EchelonApprox", d["EchelonApprox"][sd])
