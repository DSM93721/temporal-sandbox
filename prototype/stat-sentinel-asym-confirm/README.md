# Fresh-seed confirmation prototype (PILOT-013)

Independent replication of PILOT-012 with four **new mutually disjoint seed domains**, same asymmetric two-state Poisson world, general 2×2-transition HMM EM, sample sizes, candidate deltas, and threshold rule.

- Preregistration: [../../experiments/PILOT-013-independent-asym-confirmation.md](../../experiments/PILOT-013-independent-asym-confirmation.md)
- Results: [../../experiments/PILOT-013-RESULTS.md](../../experiments/PILOT-013-RESULTS.md)
- Evidence: [evidence/confirmation-evidence.json](evidence/confirmation-evidence.json) (SHA256 `cf8492dd…`)

## Files

| File | Purpose |
|---|---|
| `confirm-seeds.mjs` | New domains fit `0x51a7e301`, train `0x51a7e302`, test `0x7e57c303`, shift `0x7e57c304`; deterministic seed lists and disjointness check |
| `run-pilot.mjs` | Same EM/filter pipeline as PILOT-012, using the new seeds |
| `test/confirm.test.mjs` | Seed determinism/disjointness and fresh-seed marginal moments ≈6/15 |

## Reproduce

```powershell
node --test research-temporal-sandbox/prototype/stat-sentinel-asym-confirm/test/confirm.test.mjs
node research-temporal-sandbox/prototype/stat-sentinel-asym-confirm/run-pilot.mjs
```

Recorded run (~93.08 s total, EM 10.17 s, 15 iterations): λL=5.002115694353852, λH=14.985785142805172, stayLow=0.9898722789063439, stayHigh=0.9081213075335126; stationary P(H)=0.0992851, mean 5.99335, variance 14.90692. Threshold 10.9938158008096; held-out false alarms 59/4000=1.475%; +3 shift detected within60 windows 998/1000=99.8%, median17 windows, one pre-change false alarm, ever detected 999/1000.

## Scope

Confirmation on fresh seeds from the same synthetic asymmetric two-state Poisson world, not external validity or other misspecifications. False alarms pass the 1.5% cap by only one event; next step should lower the calibration target or add validation-set/conformal margin.
