import sys, os
base = os.path.abspath("research-temporal-sandbox/experiments/h63-invmgmt-pilot")
sys.path.insert(0, os.path.join(base, "deps")); sys.path.insert(0, os.path.join(base, "ref"))
import numpy as np, inspect
from gym_invmgmt import CoreEnv
from gym_invmgmt import demand_engine as de
src = inspect.getsource(de)
for kw in ["shock", "combined_chaos"]:
    idx = [i for i,l in enumerate(src.splitlines()) if kw in l]
    print(kw, "mentions at", idx[:12])
print("\n".join(src.splitlines()[0:40]))
env = CoreEnv(scenario="network", demand_config={"type":"combined_chaos","effects":["trend","seasonal","shock"],"base_mu":20,"use_goodwill":False}, num_periods=30, backlog=False)
obs,_ = env.reset(seed=42)
D = np.array(env.D[:30]).sum(axis=1)
print("D total per period:", np.round(D,1))
print("D shape:", np.array(env.D).shape, "sum over periods", D.sum())
