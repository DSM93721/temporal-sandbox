# Asymmetric-persistence misspecification stress prototype (PILOT-011)

Targeted model-misspecification test of the PILOT-010 joint pipeline: the true normal world is still two-state Markov-modulated Poisson with marginal mean 6 and variance 15, but its state persistence is asymmetric (`L→H=.01`, `H→L=.09`, stationary `P(H)=.1`, emission rates 5/15). EM and the detector still assume a symmetric transition probability.

- Preregistration: [../../experiments/PILOT-011-misspecified-asymmetry.md](../../experiments/PILOT-011-misspecified-asymmetry.md)
- Results: [../../experiments/PILOT-011-RESULTS.md](../../experiments/PILOT-011-RESULTS.md)
- Evidence: [evidence/misspec-evidence.json](evidence/misspec-evidence.json) (SHA256 `bf47aa27…`)

## Files

| File | Purpose |
|---|---|
| `asym-rng.mjs` | New disjoint seed domains and deterministic asymmetric two-state Poisson generator with stationary mean 6/variance 15; optional additive shift |
| `run-pilot.mjs` | Fits symmetric HMM by EM on 400 misspecified normal streams; threshold on 1500; evaluates 4000 held-out normal and 1000 +3 shifted streams with unknown-delta mixture |
| `test/asym.test.mjs` | Determinism, seed-domain disjointness, marginal mean≈6/variance≈15, shifted mean≈9 |

## Reproduce

```powershell
node --test research-temporal-sandbox/prototype/stat-sentinel-misspec/test/asym.test.mjs
node research-temporal-sandbox/prototype/stat-sentinel-misspec/run-pilot.mjs
```

Recorded run (~89.4 s): EM 14 iterations converged, rates ≈5.004/14.976 but symmetric p=.9832; implied stationary mean 9.990 and variance 34.852 (true6/15) → M1 REFUTED. Held-out false alarms 61/4000=1.525% >1.5% → M3 REFUTED. Detection was 100% within60 windows, median16, but this cannot outweigh broken model fit and false-alarm breach. M2/M4/M5 pass.

## Scope

One directed misspecification with matched marginal mean/variance. Not a general robustness statement; do not read the high detection rate as “misspecification harmless”. Other initializations, state counts, non-Poisson/heavy-tailed/temporally varying processes, and real data remain untested.
