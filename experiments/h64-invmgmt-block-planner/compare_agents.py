import csv
p="research-temporal-sandbox/experiments/h62-invmgmt-audit/benchmark_final_merged.csv"
rows=list(csv.DictReader(open(p,newline="",encoding="utf-8-sig")))
r=next(x for x in rows if x["ScenarioKey"]=="A_Core|base|trend+seasonal+shock|GW:False|BL:False|MARL:False")
vals=[]
for k,v in r.items():
    if k.endswith("_Profit") and k not in ("Oracle_Profit","Oracle_Profit_Std"):
        try: vals.append((float(v),k))
        except: pass
for v,k in sorted(vals, reverse=True): print(f"{v:10.2f}  {k}")
print("Oracle", r["Oracle_Profit"], "our P", 1727.01)
