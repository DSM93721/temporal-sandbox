# H62 结果：gym-invmgmt 便宜审计通过（第一候选成立，非端到端 pilot）

> 2026-12-26 23:0x Asia/Shanghai。预注册见 `AUDIT.md`（运行前写）。**判定：Q1–Q4 全部 PASS → `gym-invmgmt` 0.2.1 可作为“可执行决策小世界”的第一候选。** 本轮只审计环境可用性/确定性/公开基线的存在，**不是**五维门禁、不是净收益、没有 LLM 臂。

## 判据与证据

| 判据 | 结果 | 证据 |
|---|---|---|
| Q1 便宜可跑 | PASS | 独立 venv（Python 3.13.14）`pip install gym-invmgmt` 成功（gym-invmgmt 0.2.1 + gymnasium 1.4.0 + numpy 2.5.5 + scipy 1.18.1 + matplotlib 3.11.2 等，纯 wheel）；`audit_run.py` 全部运行 **0.49s**。MultiEchelon-v0：obs 71 / act 11，30 步，固定动作 10 总 reward **411.47**；Serial-v0：act 3，30 步总 reward **−199.70**。 |
| Q2 确定性 | PASS | 同 seed + 同固定常量策略各跑两次：MultiEchelon-v0（seed 42）逐期 reward 的浮点 repr 完全一致、array_equal_exact=true（总 411.47×2）；Serial-v0（seed 7）同样完全一致（−199.70×2）。 |
| Q3 公开强基线 | PASS | 官方论文仓库 `results/benchmark_final_merged.csv`（经 jsDelivr CDN 取回，250,983 B）解析：**26 行 × 584 列**；`Oracle_Profit`、`MSSP_Profit`、`DLP_Profit`、`Newsvendor_Profit`、`sS_Profit`、`ExpSmoothing_Profit`、`PPO_MLP_Profit`、`LLM_Policy_C_Profit` 各 **26/26 非空**。 |
| Q4 结构适配 | PASS | `demand_config={type:'shock', base_mu:25, use_goodwill:True, shock_time:15, shock_mag:2.0}` + `num_periods=50` 跑通（50 步，总 reward 364.78，第 14/15/16 步 reward 15.89/15.34/0.78）；`info` 含 `step_reward,total_inventory,total_backlog,sentiment,period`；动作是 11 维（网络）/3 维（串行）连续订货量。 |

## 引用的公开基线原文数字（CSV 解析，未重跑）

- 场景 `A_Core|base|trend+seasonal+shock|GW:False|BL:False|MARL:False`：Oracle_Profit **2067.2379**；PPO_MLP **1901.5856**；sS **1418.2123**；Newsvendor **1379.6735**；ExpSmoothing **1408.6153**；MSSP **1205.9144**；DLP **1177.9796**；LLM_Policy_C **1147.8890**。OptGap：Newsvendor 33.26%、sS 31.4%、LLM_Policy_C 44.47%。
- 场景 `B_PaperReplication|base|stationary|GW:False|BL:False|MARL:False`：Oracle **841.9742**；Newsvendor **739.8254**；sS **736.0033**；ExpSmoothing **738.9765**；PPO_MLP **581.8869**；LLM_Policy_C **638.0887**。OptGap：Newsvendor 12.13%、LLM_Policy_C 24.22%。

## 产物与哈希

- 预注册：`AUDIT.md`；脚本：`audit_run.py`（审计主脚本，0.49s）、`parse_benchmark.py`
- 原始证据：`audit-evidence.json` SHA256 `848a2571736b70f8a6bc548e410eb72fdbe0bca2f69621ee1459895e537d24e9`
- 公开基线 CSV：`benchmark_final_merged.csv` SHA256 `0a1cc9896f94365523e34cad12635fac6cc9d26c9ea3d3dad2669847e17313a7`
- 来源（2026-12-26 抓取）：PyPI `https://pypi.org/project/gym-invmgmt/`（0.2.1，MIT）；环境仓库 `https://github.com/r2barati/gym-invmgmt`；论文/基准仓库 `https://github.com/r2barati/gym-invmgmt-paper`（arXiv 2605.11355）；CSV 经 `https://cdn.jsdelivr.net/gh/r2barati/gym-invmgmt-paper@main/results/benchmark_final_merged.csv` 取回（GitHub raw 在本机超时，改用 CDN）。
- venv 位置和大小：`research-temporal-sandbox/.venv-invmgmt`，282.1 MB；按用户指示审计完即删（本文件写入后删除，已回收）。

## 边界与下一步

- 本审计**未**重跑官方任何基线/权重，CSV 数字是作者仓库的公开报告值；quickstart 只证明环境能跑、可复现，不代表策略质量。
- sdist 通过 pip 下载时在 build-deps 处失败（环境/网络问题，与已安装 wheel 无关）；不装 `.[all]`、不下载 HF 权重、不跑 26 场景全矩阵。
- 第三方包只核验版本/元数据/运行行为，未逐行审计源码。
- **下一步（另写预注册，>5min 前写清）**：选 1 个场景 + 固定 seed，让确定性策略（如 sS/Newsvendor）做“便宜常驻”基线，对照同任务同预算的 always-on LLM 与“monitor 告警→有界调查 LLM→动作/弃权”，报告 profit、Oracle gap、tokens、墙钟。先把“照搬公开基线能否在本地复现”作为便宜起点，再决定是否派子 Agent。
