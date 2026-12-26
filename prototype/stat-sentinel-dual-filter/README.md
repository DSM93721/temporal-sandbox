# H1/H0 dual-filter predictive LLR CUSUM prototype (PILOT-007)

Zero-dependency Node ESM micro-benchmark on the same two-state bursty count noise as PILOT-005/006. It runs two HMM predictive filters in parallel — normal `H0` rates (3,9) and shifted `H1` rates (6,12) — and CUSUMs the one-step log predictive likelihood ratio `log p_H1(x_t|past) − log p_H0(x_t|past)`.

- Preregistration: [../../experiments/PILOT-007-dual-filter-glr.md](../../experiments/PILOT-007-dual-filter-glr.md)
- Results: [../../experiments/PILOT-007-RESULTS.md](../../experiments/PILOT-007-RESULTS.md)
- Evidence: [evidence/dual-filter-evidence.json](evidence/dual-filter-evidence.json) (SHA256 `df567c15…`)

## Files

| File | Purpose |
|---|---|
| `dual-filter.mjs` | Two forward filters (H0/H1), per-window log predictive Bayes factor `ell_t`, CUSUM helpers |
| `run-pilot.mjs` | Threshold on 3000 correlated-normal training streams; 5000 held-out normal false alarms; 1000 +3 shifted streams detection/delay |
| `test/dual-filter.test.mjs` | Determinism/finite values; normal data favors H0 and +3 data favors H1; CUSUM arithmetic |

## Reproduce

```powershell
node --test research-temporal-sandbox/prototype/stat-sentinel-dual-filter/test/dual-filter.test.mjs
node research-temporal-sandbox/prototype/stat-sentinel-dual-filter/run-pilot.mjs
```

Recorded run (~60 s): threshold 11.216959195005082; held-out normal mean `ell_t` −0.4801; shifted post-change mean `ell_t` +0.3234; held-out false alarms 50/5000 = 1.00%; +3 shift detected within 60 windows 949/1000 = 94.9%, median delay 29 windows among detected, one pre-change false alarm, ever detected 999/1000.

## Scope

The HMM parameters and alternative `+3` direction/magnitude are the synthetic generator's truth (oracle model). This shows that exploiting the correct alternative predictive model can recover timely detection with controlled false alarms; it does not establish robustness to unknown parameters, model misspecification, unknown shift sizes, real data, or cost benefit outside this benchmark.
