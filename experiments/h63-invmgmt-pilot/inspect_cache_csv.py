import csv
for fn in ["bench_s,S.csv","bench_Newsvendor.csv","bench_LLM-Policy-C.csv"]:
    p="research-temporal-sandbox/experiments/h63-invmgmt-pilot/ref/"+fn
    rows=list(csv.DictReader(open(p, newline="", encoding="utf-8-sig")))
    print("==", fn, "rows", len(rows), "cols", len(rows[0]))
    print("cols:", [c for c in rows[0].keys()][:30])
    keys=["A_Core|base|trend+seasonal+shock|GW:False|BL:False|MARL:False", "B_PaperReplication|base|stationary|GW:False|BL:False|MARL:False"]
    for r in rows:
        if r.get("ScenarioKey") in keys:
            print({k:r.get(k) for k in ["ScenarioKey","Seed","Profit","FillRate","OracleGap","PlanTime","ReplayTime","Latency"] if k in r})
