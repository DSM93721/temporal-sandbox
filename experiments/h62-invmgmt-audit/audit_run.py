"""H62 cheap audit: is gym-invmgmt a cheap, deterministic decision world?

Run with research-temporal-sandbox/.venv-invmgmt/Scripts/python.exe
Writes audit-evidence.json next to this file. Read-only wrt package.
"""
import json
import time
import numpy as np
import gymnasium as gym
import gym_invmgmt  # noqa: F401  (registers envs)

t0 = time.perf_counter()
out = {}

# ---- Q1/Q4: quickstart multi-echelon env with fixed-seed constant policy ----
env = gym.make("GymInvMgmt/MultiEchelon-v0")
obs, info = env.reset(seed=42)
shape = env.action_space.shape
lo, hi = env.action_space.low, env.action_space.high

def const_policy(v):
    def pol(o):
        return np.clip(np.full(shape, v, dtype=float), lo, hi)
    return pol

rewards = []
done = False
while not done:
    action = const_policy(10.0)(obs)
    obs, reward, terminated, truncated, info = env.step(action)
    rewards.append(float(reward))
    done = terminated or truncated
out["quickstart_network"] = {
    "env_id": "GymInvMgmt/MultiEchelon-v0",
    "obs_shape": list(obs.shape),
    "action_shape": list(shape),
    "action_low": [float(x) for x in np.ravel(lo)][:12],
    "action_high": [float(x) for x in np.ravel(hi)][:12],
    "steps": len(rewards),
    "total_reward_const10": float(np.sum(rewards)),
    "first3_rewards": rewards[:3],
    "last3_rewards": rewards[-3:],
    "info_keys": sorted(info.keys()) if isinstance(info, dict) else str(type(info)),
}
env.close()

# ---- Q2: determinism (same seed, same fixed policy, twice) ----
def run(scenario, seed, v, **kwargs):
    env = gym.make(scenario, **kwargs)
    env.reset(seed=seed)
    shp = env.action_space.shape
    slo, shi = env.action_space.low, env.action_space.high
    pol = lambda o: np.clip(np.full(shp, v, dtype=float), slo, shi)  # noqa: E731
    rs = []
    info = None
    truncated = terminated = False
    while not (terminated or truncated):
        o, r, terminated, truncated, info = env.step(pol(None))
        rs.append(float(r))
    env.close()
    return rs

for scen, seed, v, kw in [
    ("GymInvMgmt/MultiEchelon-v0", 42, 10.0, {}),
    ("GymInvMgmt/Serial-v0", 7, 5.0, {}),
]:
    a = run(scen, seed, v, **kw)
    b = run(scen, seed, v, **kw)
    out.setdefault("determinism", {})[scen] = {
        "steps": len(a),
        "identical_full_float_repr": [repr(x) for x in a] == [repr(x) for x in b],
        "array_equal_exact": bool(np.array_equal(np.array(a), np.array(b))),
        "total_a": float(np.sum(a)),
        "total_b": float(np.sum(b)),
    }

# ---- Q4: shock demand scenario (non-stationary) runs ----
shock_kwargs = dict(
    demand_config={
        "type": "shock",
        "base_mu": 25,
        "use_goodwill": True,
        "shock_time": 15,
        "shock_mag": 2.0,
    },
    num_periods=50,
)
try:
    rs = run("GymInvMgmt/MultiEchelon-v0", 42, 10.0, **shock_kwargs)
    out["shock_demand"] = {
        "ok": True,
        "steps": len(rs),
        "total_reward_const10": float(np.sum(rs)),
        "reward_step14_15_16": rs[14:17],
    }
except Exception as e:  # pragma: no cover
    out["shock_demand"] = {"ok": False, "error": repr(e)}

# ---- Q3 helper: package metadata / provenance ----
import importlib.metadata as md
out["package"] = {
    "gym_invmgmt_version": md.version("gym-invmgmt"),
    "requires": md.requires("gym-invmgmt"),
    "python": __import__("sys").version,
    "numpy": np.__version__,
    "gymnasium": gym.__version__,
    "note": "third-party PyPI package; source not audited line-by-line, no code from downloaded archives executed",
}
out["elapsed_sec"] = round(time.perf_counter() - t0, 3)

with open(__file__.replace("audit_run.py", "audit-evidence.json"), "w", encoding="utf-8") as f:
    json.dump(out, f, ensure_ascii=False, indent=2)
print(json.dumps(out, ensure_ascii=False, indent=2))
