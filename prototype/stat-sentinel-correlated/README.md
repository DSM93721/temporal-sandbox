# Correlated-noise sentinel prototype (PILOT-005)

Tiny zero-dependency Node ESM benchmark: can PILOT-002's i.i.d.-Poisson-calibrated sentinels transfer to bursty, positively correlated counts? If we recalibrate on matched noise, what happens to false alarms and detection latency?

- Preregistration: [../../experiments/PILOT-005-correlated-noise.md](../../experiments/PILOT-005-correlated-noise.md)
- Results: [../../experiments/PILOT-005-RESULTS.md](../../experiments/PILOT-005-RESULTS.md)
- Evidence: [evidence/correlated-sentinel-evidence.json](evidence/correlated-sentinel-evidence.json)
- Evidence SHA256: [evidence/correlated-sentinel-evidence.sha256](evidence/correlated-sentinel-evidence.sha256)

## Files

| File | Purpose |
|---|---|
| `correlated-rng.mjs` | Seeded symmetric two-state Markov-modulated Poisson counts: L rate 3, H rate 9, `p_stay=0.95`; optional additive shift after index 720 |
| `run-pilot.mjs` | (1) apply frozen PILOT-002 i.i.d. thresholds to 5000 correlated-normal streams (mis-specified transfer); (2) recalibrate from 3000 correlated-normal training streams only; (3) evaluate 5000 held-out normals and 1000 Δ=+3 shifted streams |
| `test/correlated.test.mjs` | Determinism, disjoint seed domains, marginal mean≈6 with variance≈15, shifted mean≈9 |

It reuses the pure detectors from [../stat-sentinel/detectors.mjs](../stat-sentinel/detectors.mjs): single-window threshold, 30-window mean z, and one-sided CUSUM (`k=1`). Alarm rule remains strict `stat > h`.

## Reproduce

```powershell
node --test research-temporal-sandbox/prototype/stat-sentinel-correlated/test/correlated.test.mjs
node research-temporal-sandbox/prototype/stat-sentinel-correlated/run-pilot.mjs
```

The run is deterministic in streams/thresholds but wall time varies (~20.6 s on the recorded machine). It prints only bounded summaries; raw per-run delay arrays are in the evidence file.

## What it shows / does not show

In this synthetic world, old i.i.d.-calibrated thresholds false-alarmed in 62.26% / 100% / 100% of 30-day normal runs (single/rolling/CUSUM); matched recalibration restored held-out false alarms to 0.70% / 0.88% / 0.98%, but +3 shift detection within 60 windows fell to 0.7% / 41.6% / 0.1%. So calibration is not transportable and restored false-alarm control may destroy timeliness for these detectors. It does not establish behavior for real data or other dependence structures and does not measure LLM or sandbox acceleration.
