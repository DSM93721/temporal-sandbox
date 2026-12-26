# General three-state Poisson HMM prototype (PILOT-016)

Model-fix retest of PILOT-015: fit a general 3-state Poisson HMM (three emission rates plus a full 3×3 row-stochastic transition matrix) on 200 normal streams from the symmetric three-state world, then run the same unknown-delta {1.5,3,4.5} predictive mixture LLR CUSUM at the 0.5% target.

- Preregistration: [../../experiments/PILOT-016-three-state-hmm-fix.md](../../experiments/PILOT-016-three-state-hmm-fix.md)
- Results: [../../experiments/PILOT-016-RESULTS.md](../../experiments/PILOT-016-RESULTS.md)
- Evidence: [evidence/three-hmm-evidence.json](evidence/three-hmm-evidence.json) (SHA256 `bdd16002…`)

## Files

| File | Purpose |
|---|---|
| `em3.mjs` | Stationary solver, moments, scaled forward-backward Baum-Welch for general 3-state Poisson HMM (sorted by λ) |
| `multi3.mjs` | 3-state H0/H1 predictive log-likelihoods, equal-weight unknown-delta mixture evidence, CUSUM helpers |
| `run-pilot.mjs` | Fit on 200, threshold at 0.5% on 1000, evaluate 2000 normal and 500 +3 shifted streams |
| `test/em3.test.mjs` | Uniform stationary check; recover small synthetic 3-state HMM; finite deterministic evidence |

## Reproduce

```powershell
node --test research-temporal-sandbox/prototype/stat-sentinel-three-hmm/test/em3.test.mjs
node research-temporal-sandbox/prototype/stat-sentinel-three-hmm/run-pilot.mjs
```

Recorded run (~82.24 s, EM 17.67 s, 19 iterations): estimates λ=[1.996369,6.004512,10.006055], diagonal stays≈.9493–.9500, off-diagonals≈.02496–.02539, stationary≈[.336,.331,.333], mean5.98966, variance16.7187. Threshold11.2753; held-out false alarms7/2000=.35%; but +3 detected within60 windows only202/500=40.4%, median35.5, ever499/500. Q1–Q3/Q5 pass, Q4 refuted.

## Scope

Same-data prefix subsets of PILOT-015 after seeing its failure, not independent confirmation. Correct state count improves detection from 0.8% to 40.4% but still misses the preregistered ≥80%/≤30-window timeliness targets. Next compare a known-delta alternative and longer horizon to separate mixture dilution from information limits; do not move to real data before timely detection is restored.
