# EM-estimated + unknown-delta mixture prototype (PILOT-010)

Joint removal of two oracles: fit the symmetric two-state Poisson HMM from 400 independent normal streams by Baum-Welch EM (PILOT-009), then run the equal-weight shifted alternatives Δ∈{+1.5,+3,+4.5} predictive mixture vs fitted H0 (PILOT-008).

- Preregistration: [../../experiments/PILOT-010-em-plus-unknown-delta.md](../../experiments/PILOT-010-em-plus-unknown-delta.md)
- Results: [../../experiments/PILOT-010-RESULTS.md](../../experiments/PILOT-010-RESULTS.md)
- Evidence: [evidence/combined-evidence.json](evidence/combined-evidence.json) (SHA256 `1fb9afba…`)

## Reproduce

```powershell
node research-temporal-sandbox/prototype/stat-sentinel-em-multi-alt/run-pilot.mjs
```

This script reuses the already-tested `em-fit.mjs`, `multi-filter.mjs`, `correlated-rng.mjs` and `calibrateThreshold` modules. It changes only sample sizes to fit the 120 s preregistered budget: fit 400, training 1500 (allowed 15), held-out 4000, shifted 1000.

Recorded run: EM 11 iterations, 7.97 s; estimates λL=2.999073496798689, λH=8.997305487549156, p=0.9497872467536128; threshold 10.810074128976833; held-out false alarms 46/4000=1.15%; +3 shift detected within 60 windows 948/1000=94.8%, median delay 29 windows, zero pre-change alarms, ever detected 1000/1000. Total 89.61 s.

## Scope

Both the parameter oracle and exact-magnitude oracle are removed **within the assumed correct two-state symmetric Poisson HMM family and with a candidate set that contains the true +3**. Real model misspecification, other anomaly directions/shapes, and real data remain untested. Smaller sample sizes than PILOT-008/009 make comparisons descriptive rather than paired.
