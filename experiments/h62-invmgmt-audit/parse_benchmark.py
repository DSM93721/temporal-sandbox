import csv, json, hashlib, os
base = "research-temporal-sandbox/experiments/h62-invmgmt-audit"
p = os.path.join(base, "benchmark_final_merged.csv")
with open(p, newline="", encoding="utf-8-sig") as f:
    rows = list(csv.DictReader(f))
print("rows", len(rows), "cols", len(rows[0]))
print("scenarios:")
for r in rows:
    print("  ", r["ScenarioKey"])
def val(r, k):
    v = r.get(k, "")
    return v if v != "" else None
cols = ["Oracle_Profit","MSSP_Profit","DLP_Profit","Newsvendor_Profit","sS_Profit","ExpSmoothing_Profit","PPO_MLP_Profit","LLM_Policy_C_Profit"]
nonnull = {k: sum(1 for r in rows if val(r,k) not in (None,"nan","NaN")) for k in cols}
print("nonnull", json.dumps(nonnull))
for key in ["A_Core|base|trend+seasonal+shock|GW:False|BL:False|MARL:False", "B_PaperReplication|base|stationary|GW:False|BL:False|MARL:False"]:
    r = next((x for x in rows if x["ScenarioKey"] == key), None)
    if r is None:
        print("MISSING", key); continue
    print("---", key)
    for k in cols:
        print(f"  {k}: {val(r,k)}")
    print("  OptGap Oracle:", val(r,"Oracle_OptGap_Pct"), "Newsvendor:", val(r,"Newsvendor_OptGap_Pct"), "sS:", val(r,"sS_OptGap_Pct"), "ExpSmoothing:", val(r,"ExpSmoothing_OptGap_Pct"), "LLM_Policy_C:", val(r,"LLM_Policy_C_OptGap_Pct"))
for fn in ["audit-evidence.json","benchmark_final_merged.csv"]:
    q = os.path.join(base, fn)
    print("sha256", fn, hashlib.sha256(open(q,"rb").read()).hexdigest())
ev = json.load(open(os.path.join(base,"audit-evidence.json"), encoding="utf-8"))
print("quickstart", json.dumps(ev["quickstart_network"], ensure_ascii=False))
