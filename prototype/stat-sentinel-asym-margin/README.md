# Stricter false-alarm margin prototype (PILOT-014)

After PILOT-012/013 landed at 1.500%/1.475% false alarms (zero margin below the 1.5% cap), this pilot changes only the training target to 0.5% (`allowed=7` of 1500) and tests on a fresh independent seed batch from the same asymmetric two-state Poisson world.

- Preregistration: [../../experiments/PILOT-014-false-alarm-margin.md](../../experiments/PILOT-014-false-alarm-margin.md)
- Results: [../../experiments/PILOT-014-RESULTS.md](../../experiments/PILOT-014-RESULTS.md)
- Evidence: [evidence/margin-evidence.json](evidence/margin-evidence.json) (SHA256 `f02f29a8…`)

## Files

| File | Purpose |
|---|---|
| `margin-seeds.mjs` | New domains fit `0x51a7e401`, train `0x51a7e402`, test `0x7e57c403`, shift `0x7e57c404`; seed lists/disjointness |
| `run-pilot.mjs` | Same asymmetric HMM + unknown-delta mixture as PILOT-012, targetFalseAlarmRate=0.005, allowed=7 |
| `test/margin.test.mjs` | Deterministic/disjoint seed domains; fresh-seed marginal mean≈6/variance≈15 |

## Reproduce

```powershell
node --test research-temporal-sandbox/prototype/stat-sentinel-asym-margin/test/margin.test.mjs
node research-temporal-sandbox/prototype/stat-sentinel-asym-margin/run-pilot.mjs
```

Recorded run (~94.23 s total; EM 11.12 s, 15 iterations): estimates λL=5.000874749651894, λH=14.9951903837975, stayL=0.9899203034438454, stayHigh=0.9099569549111969; stationary high 0.1006734, mean 6.007036, variance 15.050573. Threshold 11.900060932715078, training false alarms 7/1500=0.4667%. Held-out false alarms 22/4000=0.55% (vs 1.500%/1.475% at the 1% target); +3 shift detected within60 windows 996/1000=99.6%, median18 windows, two pre-change false alarms, ever detected 998/1000.

## Scope

Fresh seeds from the same synthetic asymmetric two-state Poisson HMM. Not real data or other misspecifications. The observed 0.55% held-out false alarm is not a universal bound; allowed=7 is a small calibration count. Next test a second misspecification (three-state, overdispersed/non-Poisson, time-varying) under this stricter operating point.
