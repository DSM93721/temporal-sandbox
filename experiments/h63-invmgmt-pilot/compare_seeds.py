import csv, json
base="research-temporal-sandbox/experiments/h63-invmgmt-pilot/ref/"
key="A_Core|base|trend+seasonal+shock|GW:False|BL:False|MARL:False"
def load(fn):
    return {int(r["Seed"]): r for r in csv.DictReader(open(base+fn, newline="", encoding="utf-8-sig")) if r["ScenarioKey"]==key}
oracle=load("bench_Oracle.csv"); ss=load("bench_s,S.csv"); nv=load("bench_Newsvendor.csv"); llm=load("bench_LLM-Policy-C.csv")
print("seed  Oracle     sS       Newsvend  LLM-Policy-C   sS/Oracle  LLM/Oracle")
for sd in sorted(oracle):
    o=float(oracle[sd].get("Profit","nan")); s=float(ss[sd]["Profit"]); n=float(nv[sd]["Profit"]); l=float(llm[sd]["Profit"])
    print(f"{sd:5d} {o:9.2f} {s:9.2f} {n:9.2f} {l:9.2f}   {100*s/o:6.2f}%  {100*l/o:6.2f}%")
print("cols Oracle:", list(oracle[42].keys())[:18])
print("LLM policy queries/failures seed42:", {k:llm[42].get(k) for k in ["TotalQueries","ParseFailures","ParseFailureRate"]})
