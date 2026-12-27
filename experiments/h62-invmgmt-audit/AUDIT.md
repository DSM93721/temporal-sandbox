# H62 便宜审计：gym-invmgmt 能否作为“可执行决策小世界”的第一候选

> 预注册（2026-12-26 23:0x Asia/Shanghai，运行前写）。只做 ≤10 分钟的便宜审计，不是端到端 pilot，不声称净收益/五维通过。

## 假设
H62：`gym-invmgmt` 0.2.1（MIT，PyPI 纯 Python wheel，CPU-only）是一个便宜、确定性、带公开强基线的库存决策模拟器，可作为下一阶段“告警→有界调查→动作/弃权→同预算比较”的可执行小世界第一候选。

## 判据（全过才候选成立）
- Q1 便宜可跑：独立 venv（Python 3.13）里 `pip install gym-invmgmt` 成功；quickstart 的 env reset/step 循环在 CPU 上跑通、无报错；安装+运行 ≤10 min。
- Q2 确定性：同一 seed、同一固定策略跑两次，逐 period reward/profit 完全一致。
- Q3 公开强基线可查：官方论文仓库的 `results/benchmark_final_merged.csv` 可获取，含 ≥2 个非 LLM 基线 + Oracle 的逐场景结果，能引用具体数字。
- Q4 结构适配：环境有非平稳 demand（如 shock）与逐期 profit/reward，且动作是真实决策（订货量），不是异常分数。

## 判定与决策改变
- 全过 → gym-invmgmt 为第一候选；下一步另写预注册：同任务同预算比较 确定性策略(便宜常驻) / always-on LLM / monitor 告警后有限调查 LLM，产出 profit、oracle gap、tokens、墙钟。
- 任一不过 → 放弃该候选或换候选（SREGym-Lite 需 Kind 8vCPU/16GB 不算便宜；备选 CausalOpsBench、Factory-simulator）。

## 预算与停止线
≤10 min、父 own 不派子 Agent、不下载大权重、不跑 26 场景全矩阵。
