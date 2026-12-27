# H65 预注册：H64 块滚动 LLM 订货规划的多 seed 确认

> 2026-12-27 Asia/Shanghai，LLM 调用前写。H64 在 seed 42 上首次给出正 pilot 信号（P=1727.01 ≥ 1.01×B*=1569.24）。H65 检验它能否在 **3 个未用于提示设计的 canonical seeds**（123、456、789，canonical 顺序第 2–4 个）复现。本轮不调 prompt/门槛/seed 集合。

## 1. 冻结世界与协议（与 H64 相同）

- `CoreEnv(scenario="network", demand_config={"type":"combined_chaos","effects":["trend","seasonal","shock"],"base_mu":20,"use_goodwill":False}, num_periods=30, backlog=False)`；seeds ∈ {123, 456, 789}；gym-invmgmt 0.2.1；`h63-invmgmt-pilot/deps` + `.venv-tsbad312` 的 Python 3.12.10。
- 协议同 H64：6 块 × 5 期；每块开始派 1 个**全新** subagent，给同一静态世界描述（11 条链接索引/L/p/初始库存/持有成本/需求特征）+ 该 seed 在该块开始时的可观测状态包（`state_at_seed.py <seed> <t>` 产出，结构同 H64）；要求只返回 `{"orders":[[11 numbers]×5]}`；解析后 clip 到 [0,3100] 直接执行；无效→该块 fallback 默认参数 base-stock 控制器并记 parse_failure。prompt 禁用工具；事后从 session logs 检查 tool 事件数。
- 不重试、不换 seed、不加 seed；3 个 seed 全跑（sequential 123→456→789；中途结果不改变后续 seed 或门槛）。

## 2. 各 seed 的确定性基线（本轮前由 `compute_baselines.py` / 官方 caches 得到）

| seed | B\*（默认参数 base-stock，零 token） | 复现门槛 B\*×1.01 | sS | Oracle | 官方LLM-Policy-C | PPO-MLP | PPO-Transformer | ST-PPO | MSSP-I | SAC-B | EchelonApprox |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 123 | 1446.5663 | **1461.0319** | 1380.398 | 2028.388 | 1110.93 | 1859.21 | 1864.60 | 1858.65 | 1994.85 | 1604.21 | 1538.21 |
| 456 | 1534.6157 | **1549.9618** | 1434.0635 | 2037.629 | 1102.13 | 1874.66 | 1880.61 | 1874.66 | 2016.06 | 1623.17 | 1618.34 |
| 789 | 1415.5528 | **1429.7083** | 1351.4118 | 1990.442 | 1081.42 | 1819.23 | 1824.98 | 1819.03 | 1983.54 | 1564.33 | 1526.15 |

- B\* 在全部 10 个 canonical seeds 上都高于官方 sS：均值 1499.86 vs sS；seed42 B*=1553.70（H64 参照）。
- 公开强基线（PPO-MLP/Transformer/ST-PPO ≈1819–1881、MSSP-I 1983–2016）在同 seed 上仍显著高于 B\*；仅作上下文，Q2 只对 B\*。

## 3. 判据

- **Q1 可行性**：3 seeds × 6 块共 18 个 block JSON 全部可解析、5×11、数值在 [0,3100]；记录任何 fallback。
- **Q2 复现（主判据）**：3 个 seed 中 **至少 2 个**满足 `P_s ≥ 1.01 × B*_s`（门槛：123→1461.0319，456→1549.9618，789→1429.7083）→ PASS；否则 FAIL。
- **Q3 次要报告**：逐 seed profit、相对 B\* 的百分比、Oracle gap、逐块累计轨迹；均值/中位相对增益；与同 seed 公开强基线对照；每块 tokens 与活动墙钟；tool 事件数；答案与日志一致性。

## 4. 成本/停止线

- 每个 seed 6 个 fresh subagent，共 18 个；预计 ~0.8–1.0M tokens、墙钟 ~30 min（子会话实测 H64 每 seed 277,382 tokens / ≈9.4 min 活动墙钟）。
- 不派额外复核者；这是 n=3 确认性 pilot，仍非五维/净收益；如时间/预算中断，只报已跑部分，不补判 PASS/FAIL。
- 完成后把结果写入 `RESULTS.md` 与 LAB（研究/B 账本），不自动发布 GitHub。
