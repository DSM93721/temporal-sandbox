import sys, os, json, re
base = os.path.abspath("research-temporal-sandbox/experiments/h64-invmgmt-block-planner")
sys.path.insert(0, os.path.join(os.path.dirname(base), "h63-invmgmt-pilot", "deps")); sys.path.insert(0, os.path.join(os.path.dirname(base), "h63-invmgmt-pilot", "ref"))
import numpy as np
from gym_invmgmt import CoreEnv
KW = dict(scenario="network", demand_config={"type":"combined_chaos","effects":["trend","seasonal","shock"],"base_mu":20,"use_goodwill":False}, num_periods=30, backlog=False)
blocks=[]
for b in range(6):
    txt=open(os.path.join(base,"answers","block%02d.txt"%b),encoding="utf-8-sig").read()
    m=re.search(r"\{.*\}", txt, re.DOTALL); data=json.loads(m.group(0)); o=data["orders"]
    assert isinstance(o,list) and len(o)==5
    flat=[x for row in o for x in row]
    assert len(flat)==55 and all(isinstance(x,(int,float)) and not isinstance(x,bool) for x in flat)
    blocks.append(o)
    print("block",b,"rows",len(o),"cols",[len(r) for r in o],"min",min(flat),"max",max(flat),"out_of_bounds",sum(1 for x in flat if x<0 or x>3100),"nonzero",sum(1 for x in flat if x!=0),"sum",sum(flat))
env=CoreEnv(**KW); obs,_=env.reset(seed=42); done=False; t=0; rewards=[]
while not done:
    b=t//5; k=t%5; a=np.array(blocks[b][k],dtype=float)
    hi=np.asarray(env.action_space.high); lo=np.asarray(env.action_space.low); ac=np.clip(a,lo,hi)
    assert np.allclose(a,ac), "out of bounds at t=%d"%t
    obs,r,term,trunc,info=env.step(ac); rewards.append(float(r)); done=term or trunc; t+=1
print("steps",t,"profit",float(np.sum(rewards)),"sum env.P",float(np.sum(env.P[:env.period,:])))
cum=0
for b in range(6):
    rs=rewards[5*b:5*b+5]; cum+=sum(rs); print("block",b,"t",5*b,"..",5*b+4,"subtotal",round(sum(rs),3),"cumulative",round(cum,3),"minrow",round(min(rs),2),"maxrow",round(max(rs),2))
O=2039.41
for name,v in [("LLM_block_planner",1727.01),("B*",1553.6999051881614),("sS",1466.609882852992),("Oracle",O),("officialQwen",1125.7477510118597)]:
    print(name,"gap%",round(100*(1-v/O),2))
print("P vs B*:", round(1727.01-1553.6999051881614,4), "pct", round(100*(1727.01/1553.6999051881614-1),3))
print("threshold",1553.6999051881614*1.01,"P>=thr:",1727.01>=1553.6999051881614*1.01)
print("shock?", "D15", float(np.sum(env.D[15])), "D14", float(np.sum(env.D[14])))
