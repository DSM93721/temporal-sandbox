# Multi-alternative HMM mixture CUSUM prototype (PILOT-008)

Zero-dependency Node ESM micro-benchmark extending PILOT-007 to an unknown drift magnitude within a candidate set. It runs the normal HMM filter `H0` plus three shifted filters `H1δ` for δ ∈ {+1.5,+3,+4.5}, averages their one-step predictive probabilities with equal weights, and CUSUMs the log predictive likelihood ratio against H0.

- Preregistration: [../../experiments/PILOT-008-unknown-delta.md](../../experiments/PILOT-008-unknown-delta.md)
- Results: [../../experiments/PILOT-008-RESULTS.md](../../experiments/PILOT-008-RESULTS.md)
- Evidence: [evidence/multi-alt-evidence.json](evidence/multi-alt-evidence.json) (SHA256 `2c254888…`)

## Files

| File | Purpose |
|---|---|
| `multi-filter.mjs` | Forward predictive filters for H0 and each H1δ; equal-weight log-mixture evidence `ell_t`; re-exported CUSUM helpers |
| `run-pilot.mjs` | Train threshold on 3000 correlated-normal streams; evaluate 5000 held-out normals and 1000 +3 shifted streams |
| `test/multi-filter.test.mjs` | Determinism/finiteness; normal data favors H0 and +3 shifted data favors the mixture; CUSUM sanity |

## Reproduce

```powershell
node --test research-temporal-sandbox/prototype/stat-sentinel-multi-alt/test/multi-filter.test.mjs
node research-temporal-sandbox/prototype/stat-sentinel-multi-alt/run-pilot.mjs
```

Recorded run (~115.2 s, near the 120 s stop line): threshold 10.79453661251793; normal held-out mean `ell_t` −0.3573617503025682; +3 post-change mean `ell_t` +0.3116811048408076; held-out false alarms 57/5000=1.14%; +3 shift detected within 60 windows 948/1000=94.8%, median delay 29 windows among detected, zero pre-change alarms, ever detected 1000/1000.

## Scope

The base HMM parameters and H0 are still the synthetic generator's truth, and the candidate set happens to include Δ=+3. This removes the exact-magnitude oracle, not the model-parameter oracle. It does not establish behavior when the true magnitude lies outside the candidate set, when parameters are estimated or misspecified, for other anomalies, or for real data. Runtime scales with the number of alternatives and is already close to the preregistered budget.
