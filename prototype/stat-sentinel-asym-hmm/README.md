# General 2×2-transition Poisson HMM prototype (PILOT-012)

Follow-up fix to PILOT-011: allow state-specific persistence instead of one shared `p_stay`. Baum-Welch fits four parameters `(λL, λH, stayLow=T_LL, stayHigh=T_HH)` on 400 normal streams from the asymmetric generator; detection uses the fitted asymmetric transition matrix for H0 and the Δ∈{1.5,3,4.5} equal-weight H1 mixture.

- Preregistration: [../../experiments/PILOT-012-asymmetric-hmm.md](../../experiments/PILOT-012-asymmetric-hmm.md)
- Results: [../../experiments/PILOT-012-RESULTS.md](../../experiments/PILOT-012-RESULTS.md)
- Evidence: [evidence/asym-hmm-evidence.json](evidence/asym-hmm-evidence.json) (SHA256 `5f862f85…`)

## Files

| File | Purpose |
|---|---|
| `asym-em.mjs` | Scaled forward-backward Baum-Welch for two-state Poisson HMM with general row-stochastic 2×2 transitions; stationary distribution/implied moments |
| `asym-multi.mjs` | Predictive filters using asymmetric transitions; equal-weight H1δ mixture evidence; CUSUM helpers |
| `run-pilot.mjs` | Same asymmetric world/seeds as PILOT-011: fit on 400 normal streams, train threshold on 1500, test 4000 normal and 1000 +3 shifted |
| `test/asym-hmm.test.mjs` | Recover small asymmetric HMM; deterministic/finite mixture evidence |

## Reproduce

```powershell
node --test research-temporal-sandbox/prototype/stat-sentinel-asym-hmm/test/asym-hmm.test.mjs
node research-temporal-sandbox/prototype/stat-sentinel-asym-hmm/run-pilot.mjs
```

Recorded run (~95.17 s total, EM 10.39 s, 15 iterations): λL=5.000232204467963, λH=14.979741235738206, stayLow=0.9900886169765823, stayHigh=0.9105668852153583; stationary P(H)=0.0997678, mean 5.99587, variance 14.94052. Threshold 10.867149977171016; held-out false alarms 60/4000=1.500% (exactly at the pre-registered ceiling); +3 shift detected within60 windows 1000/1000, median16 windows, zero pre-change alarms.

## Scope

Same-data follow-up after PILOT-011, not independent confirmation. Passing with zero false-alarm margin is fragile; new seeds/larger calibration or conformal thresholding are needed before relying on the guarantee. Still assumes a two-state Poisson HMM family, a candidate set containing +3, and synthetic data.
