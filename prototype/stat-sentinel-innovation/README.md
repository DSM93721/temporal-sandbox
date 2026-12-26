# HMM-innovation CUSUM prototype (PILOT-006)

Zero-dependency Node ESM micro-benchmark on the same two-state bursty count noise as PILOT-005. A one-step HMM predictive filter whitens the correlated counts; a one-sided CUSUM (`k=0.5`) runs on standardized innovations.

- Preregistration: [../../experiments/PILOT-006-innovation-whitening.md](../../experiments/PILOT-006-innovation-whitening.md)
- Results: [../../experiments/PILOT-006-RESULTS.md](../../experiments/PILOT-006-RESULTS.md)
- Evidence: [evidence/innovation-evidence.json](evidence/innovation-evidence.json) (SHA256 `717f5f3f…`)

## Files

| File | Purpose |
|---|---|
| `innovation.mjs` | Known-HMM predictive mean/variance, standardized innovation `z_t`, CUSUM max/first-alarm helpers |
| `run-pilot.mjs` | Train threshold on 3000 correlated-normal streams, evaluate 5000 held-out normals and 1000 +3 shifted streams |
| `test/innovation.test.mjs` | Determinism; white-innovation diagnostics on synthetic correlated data; positive drift after shift; CUSUM arithmetic |

## Reproduce

```powershell
node --test research-temporal-sandbox/prototype/stat-sentinel-innovation/test/innovation.test.mjs
node research-temporal-sandbox/prototype/stat-sentinel-innovation/run-pilot.mjs
```

Recorded run: 42.37 s, threshold 12.19476975124633, held-out false alarm 53/5000 = 1.06%; residuals mean −2.59e-4, sd 1.000084, lag-1 autocorrelation −1.01e-4; +3 shift detected within 60 windows 526/1000 = 52.6%, median delay 27 windows among detected, ever detected 1000/1000. Thus **W1/W2/W4 pass, W3 refuted** (needs ≥80%).

## Scope

The HMM parameters are the true synthetic generating parameters (not estimated from data); this is an oracle-model ablation, not a field-ready anomaly detector. It shows that correct whitening recovers innovation calibration and improves on raw-count matched calibration, but this particular innovation CUSUM still misses about half of +3 shifts in 10 simulated hours. It does not prove real-data performance, robustness to model misspecification, or overall cost advantage.
