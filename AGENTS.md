# Workspace rules

## Web search and source gathering

- **Use the runtime's built-in `web_search` first for international papers, official documentation, and overseas APIs.** Treat returned snippets as leads; cite URLs and verify key claims at the source where possible.
- **GitHub may be reachable through a domestic/accessible route**: try that route or a cache/CDN mirror first; if it is unavailable, incomplete, or timed out, switch immediately to the built-in `web_search`/fetch path rather than retrying the same URL.
- **SOP `web:*` is supplementary**: useful for cached/approved fetches, Chinese-accessible sites, GitHub via a reachable mirror, privacy preflight, and fallback when built-in fetching fails. Its search backend often returns China-biased or irrelevant results; do not keep retrying one failing URL or treating empty/irrelevant SOP results as evidence that a source does not exist.
- For literature/repository surveys, diversify sources: peer-reviewed papers or preprints, benchmark reports, official project docs/README, source code/issues, and industrial practice. Record title/author/year/URL and separate "what source says" from "what we infer".

## Research throughput and external evidence

- **External-first before any experiment over 5 minutes.** Write down the strongest existing baseline, which baseline we expect to beat, and which decision the result would change. If no decision changes, do not run it.
- **Use existing benchmarks and code before inventing.** Verify availability and data type for TSB-AD/TSB-UAD/TimeEval and similar public benchmarks, then reproduce 1–2 strong reference baselines locally. Self-developed methods continue only when they show a clear gain on a public benchmark.
- **Differentiate subagents by role and information source.** Do not ask eight same-model agents for repeated opinions. Assign different papers/repos/issues, data curation, independent reproduction, or adversarial review; spawn only when a distinct context or responsibility is needed.
- **Measure information value before spending compute.** Models run in seconds; many agent loops and re-reads are the slow part. Spend compute on public-benchmark sweeps, real-data downloads, and baseline reproductions—not on 20-minute private sample-and-register loops.
- **Pull back to decision level.** Anomaly detection is a component. The goal is to test whether cheap always-on monitoring, sleep, LLM waking, isolated investigation and parent/child budgets beat always-on or human baselines with net benefit. Without an actionable task and measurable costs, detector scores cannot answer the big goal.
