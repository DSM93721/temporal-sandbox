# Stat Sentinel 微原型（PILOT-002 / TS-33）

零第三方依赖的 Node ESM 统计哨兵微基准：带种子的 Poisson 计数噪声、三种检测器、只由训练种子选择的阈值，以及独立留出的误报/检出/延迟评测。

- 预注册：[../../experiments/PILOT-002-stat-sentinel.md](../../experiments/PILOT-002-stat-sentinel.md)
- 结果：[../../experiments/PILOT-002-RESULTS.md](../../experiments/PILOT-002-RESULTS.md)
- 原始证据：[evidence/stat-sentinel-evidence.json](evidence/stat-sentinel-evidence.json)
- 证据 SHA256：[evidence/stat-sentinel-evidence.sha256](evidence/stat-sentinel-evidence.sha256)

## 文件

| 文件 | 作用 |
|---|---|
| `config.mjs` | 冻结参数：4320 窗（30 模拟日）、每窗 600 s、λ0=6、t0=720、位移 7/8/9、各 3000/5000/1000 条种子流 |
| `rng.mjs` | `mixSeed` 域分离、`mulberry32`、Knuth Poisson 采样、种子集不相交检查 |
| `detectors.mjs` | D1 单窗阈值；D2 30 窗均值 z 分数；D3 单边 CUSUM；严格 `stat > h`，训练最大统计量校准 |
| `run-pilot.mjs` | 生成训练基线并估 μ/σ→校准阈值→留出正常与漂移评测→写原始证据；报告 `elapsedMs` |
| `test/stat-sentinel.test.mjs` | 可重放、种子域互斥、Poisson 均值、阈值校准、三检测器单元测试（6 项） |

## 复现

```powershell
node --test research-temporal-sandbox/prototype/stat-sentinel/test/stat-sentinel.test.mjs
node research-temporal-sandbox/prototype/stat-sentinel/run-pilot.mjs
```

重跑会写新的 `generated_at_utc` 与实测耗时；随机流、阈值、计数结果由固定种子确定。单次完整评测约 22.6 s（本机 2026-12-26）；原始证据保存每条流的种子域公式与检出延迟数组，不保存 11,000 条完整计数。

## 本试点能说与不能说

**能说（仅此合成世界）：** 在 1% 训练误报预算、独立留出正常流与 +1/+2/+3 均值漂移下，单窗阈值对持续小漂移很差，而 30 窗均值 z 与 CUSUM 对 +3 漂移在 10 模拟小时内 >99% 检出。三种检测器在留出基线中的误报为 0.76% / 1.06% / 1.36%，阈值未用留出集调参。

**不能说：** 对任意现实数据、未知/相关/非平稳噪声、未知变点都有效；告警“有意义”由预先选定的均值漂移与延迟窗口定义，不是通用语义异常；阈值校准、训练数据、误报/漏报代价仍需计入真实总成本。运行时零模型调用不等于让 Agent 设计/理解这工作零 token。
