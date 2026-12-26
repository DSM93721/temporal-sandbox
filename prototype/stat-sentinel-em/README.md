# EM-estimated HMM dual-filter prototype (PILOT-009)

Zero-dependency Node ESM benchmark that fits the two-state symmetric Poisson HMM parameters from 500 independent **normal** streams using scaled Baum-Welch EM, then runs the PILOT-007 H1(+3)/H0 dual-filter predictive likelihood-ratio CUSUM using the estimated parameters.

- Preregistration: [../../experiments/PILOT-009-em-estimated-params.md](../../experiments/PILOT-009-em-estimated-params.md)
- Results: [../../experiments/PILOT-009-RESULTS.md](../../experiments/PILOT-009-RESULTS.md)
- Evidence: [evidence/em-evidence.json](evidence/em-evidence.json) (SHA256 `153bf8b5…`)

## Files

| File | Purpose |
|---|---|
| `em-fit.mjs` | New fit seed domain, normal stream generator, scaled forward-backward Baum-Welch for symmetric two-state Poisson HMM |
| `run-pilot.mjs` | EM fit on 500 normal streams → estimated H0/H1 filters → threshold on 3000 normal training streams → held-out 5000 normal + 1000 +3 shifted streams |
| `test/em-fit.test.mjs` | Seed determinism/distinctness; recover a small synthetic HMM with different true params |

## Reproduce

```powershell
node --test research-temporal-sandbox/prototype/stat-sentinel-em/test/em-fit.test.mjs
node research-temporal-sandbox/prototype/stat-sentinel-em/run-pilot.mjs
```

Recorded run (~64.58 s total; EM 8.89 s, 11 iterations converged): estimates λL 2.9977392947474057, λH 8.997644528824171, p 0.9496787729580364; threshold 11.228882940783887; held-out false alarms 50/5000=1.00%; +3 shift detected within 60 windows 949/1000=94.9%, median delay 29 windows, one pre-change false alarm, ever detected 999/1000.

## Scope

Parameters were estimated from a generous 500×4320 independent normal sample from the correct symmetric two-state Poisson HMM. The alternative `+3` magnitude is still assumed known (PILOT-007 protocol), and true p/λ/structure changing over time, outlier contamination, small samples, unknown shift magnitude combined with estimated parameters, and real data are untested. This removes the parameter oracle in this synthetic setting, not the model-family oracle.
