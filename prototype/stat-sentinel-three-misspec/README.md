# Three-state-noise misspecification prototype (PILOT-015)

Second, deeper model-misspecification test: the true normal process has three persistent symmetric Poisson states (rates 2,6,10; uniform; stay .95), while EM and detection still use a fitted general 2×2-transition two-state HMM. Everything is evaluated at the stricter 0.5% training false-alarm target.

- Preregistration: [../../experiments/PILOT-015-three-state-misspec.md](../../experiments/PILOT-015-three-state-misspec.md)
- Results: [../../experiments/PILOT-015-RESULTS.md](../../experiments/PILOT-015-RESULTS.md)
- Evidence: [evidence/three-state-evidence.json](evidence/three-state-evidence.json) (SHA256 `5d9cec99…`)

## Files

| File | Purpose |
|---|---|
| `three-rng.mjs` | Fresh seed domains and deterministic 3-state symmetric Poisson generator; optional +3 shift |
| `run-pilot.mjs` | Fit 2-state asymmetric HMM on 400 three-state normal streams; threshold at 0.5% on 1500; evaluate 4000 held-out normal and 1000 +3 shifted streams |
| `test/three.test.mjs` | Determinism/seed disjointness; marginal mean≈6/variance≈16.67; shifted mean≈9 |

## Reproduce

```powershell
node --test research-temporal-sandbox/prototype/stat-sentinel-three-misspec/test/three.test.mjs
node research-temporal-sandbox/prototype/stat-sentinel-three-misspec/run-pilot.mjs
```

Recorded run (~91.0 s): two-state EM 16 iterations gives λ≈2.13/8.26, stays .9335/.9612, implied mean 5.99875/variance14.7383 (S1 coarse pass); threshold 91.2266; held-out false alarms 29/4000=0.725% (within 1.0% margin goal); but +3 detection within60 windows only 8/1000=0.8%, median delay among those 45.5, ever detected 1000/1000. S4 REFUTED.

## Scope

One symmetric three-state Poisson synthetic case. It shows false-alarm margin and marginal-moment fit do not guarantee timely detection under state-count misspecification. Other state counts, non-Poisson/heavy-tailed/time-varying processes, and real data remain untested.
