# H64 结果：gym-invmgmt 块滚动 LLM 订货规划 — 预注册 Q2 PASS（正 pilot 信号，n=1，非 SOTA）

> 2026-12-27 08:5x Asia/Shanghai。预注册见 `PREREG.md`（LLM 调用前写）。H64 曾于 00:02 被用户叫停（block0 运行中），08:29 恢复继续；block0 同一 session 回答，其余块全新 subagent。**判定：Q1 PASS；Q2 PASS（P=1727.01 ≥ 门槛 1569.2369）；pilot 单 seed，不能称五维/净收益/最强基线。**

## 1. 冻结世界与结果总表

世界同 H63：gym-invmgmt 0.2.1，`CoreEnv(scenario="network", demand_config={"type":"combined_chaos","effects":["trend","seasonal","shock"],"base_mu":20,"use_goodwill":False}, num_periods=30, backlog=False)`，seed 42（`A_Core|base|trend+seasonal+shock|GW:False|BL:False|MARL:False`）。

| 臂 | 说明 | profit（seed 42） | vs B* | Oracle gap | LLM 调用/tokens/活动墙钟 |
|---|---|---:|---:|---:|---|
| **P（LLM 块滚动规划）** | t=0 起每 5 期由 fresh subagent 看静态网络+可观测状态包，直接给出未来 5 期 × 11 链接的订货量（6 块，带反馈） | **1727.01** | **+173.31 (+11.16%)** | **15.32%** | 6 次；**277,382 tokens（有 usage 记录下界，见 §3 更正）**；**≈9.4 min** |
| B\* | 确定性默认参数 base-stock 全 30 期（零 token，预注册主基线） | 1553.6999051881614 | 0 | 23.82% | 0 |
| sS blind | 官方 `SSPolicyHeuristicAgent`（零 token） | 1466.609882852992 | −87.09 | 28.09% | 0 |
| Newsvendor blind | 官方 `NewsvendorHeuristicAgent`（零 token） | 1431.510873824372 | −122.19 | 29.81% | 0 |
| L1（H63） | 告警后 LLM 选 6 参数 | 1479.0265113782375 | −74.67 | 27.48% | 1 次 / 29,843 tokens / 36.34s |
| L0（H63） | 静态 t=0 LLM 选 6 参数 | 1379.0694948017922 | −174.63 | 32.38% | 1 次 / 34,359 tokens / 63.87s |
| 官方 LLM-Policy-C（Qwen1.5B） | per-seed cache seed42 | 1125.7477510118597 | −427.95 | 44.80% | 1 次/集（官方未报 token） |
| Oracle | 官方 `bench_Oracle.csv` seed42 | 2039.41 | +485.71 | 0 | — |

- Q2 门槛 = B\* × 1.01 = **1569.236904240043**；P=**1727.01**，高出 **157.77**。相对 B\* 增幅 **11.16%**。
- P 比 H63 的 L1（1479.03）高 247.98、比 sS 高 260.40、比官方 Qwen LLM-Policy-C 高 601.26。

## 2. 逐块轨迹（LLM 输出直接执行；全部 JSON 合法）

| block | 期 | 该块 LLM 订单总额 | 块内 reward 小计 | 累计 reward | 备注 |
|---|---|---:|---:|---:|---|
| 0 | 0–4 | 847 | 150.03 | 150.03 | 起始 t=0 观测；与 sS 前 5 期 189.08 相比更差 |
| 1 | 5–9 | 1147 | 174.93 | 324.96 | t=10 前累计未满足需求 63.0 |
| 2 | 10–14 | 1760 | −41.60 | 283.36 | 第 9–13 期大额负 reward（缺货/积压）；此后改小单 |
| 3 | 15–19 | 205 | 515.98 | 799.34 | 冲击 D15=63 出现；库存恰好承接 |
| 4 | 20–24 | 410 | 338.85 | 1138.19 | — |
| 5 | 25–29 | 0 | 588.82 | **1727.01** | 最后一期 D29=79；全 0 订单仍靠既有库存/在途收尾 |

- Q1 PASS：6 块 `orders` 均 5 行 × 11 列数值；**全部在 [0,3100] 内**（无裁剪改变动作），全部 `parse_note=ok`，无 fallback；`blocks_logged` 30 期全部 `llm`。
- 最终 `cumulative_unmet=217.0`（sS 为 220.73）。
- 双重重放一致：`state_at.py` 的 `replay_final.json` 与独立 `validate_final.py` 都得到 **profit 1727.01**（env.P 求和亦同）。
- 子 Agent 答案与落盘/解析一致：`answer-log-match.json` 6/6 `sameJsonAsSaved=true`，`toolEventCount=0`（prompt 禁用工具，session log 无 tool 事件；仍非执行层硬隔离）。

## 3. 成本（来自各自 session log `assistant/message.usage`；墙钟为 session 首末事件）

| block | sessionId | totalTokens | input | cacheRead | output | wall (ms) |
|---|---|---:|---:|---:|---:|---:|
| 0 | <session-id> | 50,613 | 856 | 49,152 | 605 | 5,500（恢复后；整体 span 30,481,502ms 含 8h 暂停，不计） |
| 1 | <session-id> | 49,235 | 2,995 | 20,096 | 26,144 | 134,831 |
| 2 | <session-id> | 59,132 | 2,995 | 20,096 | 36,041 | 175,961 |
| 3 | <session-id> | 38,747 | 2,996 | 20,096 | 15,655 | 81,267 |
| 4 | <session-id> | 50,878 | 2,995 | 20,096 | 27,787 | 133,020 |
| 5 | <session-id> | 28,777 | 2,996 | 20,096 | 5,685 | 31,248 |
| **合计** | | **277,382** | 12,833 | 149,632 | 107,917 | **≈561.8s ≈ 9.36 min**（活动） |

- block0 的初始调用（00:01，被 STOP 的 turn）assistant message 无 usage 字段，未计入；其 token 可能略高于上行（未观测）。`cacheRead` 为 prompt cache 命中，`totalTokens = input + cacheRead + output`。
- 未折算美元，未计父代理编 prompt/解析/调度的 token（只报了 6 个子会话），所以这是子成本下界而非端到端净成本。
- **成本口径更正（2026-12-27，用户质疑后核验 `check_usage_accounting.mjs`）**：277,382 只是 **有 `usage` 字段的 assistant 消息之和**，不是子 Agent 思考的总成本。block0 被 STOP 中断的首轮 assistant/message 有 **108,513 字符 reasoning**、但 **`hasUsage=false`（无 usage 字段）**，未计入。其余回答轮的 reasoning 已计入 `outputTokens`（例：block1 reasoning 107,116 chars ↔ outputTokens 26,144，约 0.244 token/char）。按 block1 同模型同批比例折算，block0 中断轮约 +26,485 output tokens（估），即有记录总和约 **≥303,867 tokens**。故 277,382 是**有记录下界**，不能写成“子 Agent 思考没花 token”。估计值仅为量级；中断轮可能还含未记入的输入侧。

## 4. 对照：公开强基线（同 seed 42，官方 per-seed caches）

| 基线（官方 cache） | seed42 profit | 备注 |
|---|---:|---|
| MSSP-I（informed solver） | 2029.62 | 仅作参考（informed tier，知道 demand 期望） |
| PPO-Transformer | 1879.58 | 公开 RL 基线 |
| PPO-MLP | 1874.83 | 公开 RL 基线 |
| ST-PPO | 1873.63 | 公开 RL 基线 |
| **P（本 run，LLM 块滚动，6 次调用）** | **1727.01** | |
| SAC-B | 1620.73 | 公开 RL 基线 |
| EchelonApprox | 1614.52 | informed heuristic |
| B\*（默认参数 base-stock，零 token） | 1553.70 | 我们预注册的便宜基线 |
| sS / Newsvendor | 1466.61 / 1431.51 | 官方 blind heuristics |
| 官方 LLM-Policy-C（Qwen1.5B） | 1125.75 | 官方 LLM 基线 |

- **P 只超过零 token 便宜基线和官方 Qwen LLM，未超过公开强基线 PPO-MLP/PPO-Transformer/ST-PPO（1873–1880）与 MSSP-I（2029.62）。** P 达到 Oracle 的 84.68%。
- 这些强基线需要训练/求解成本，本 run 没做同预算总成本对照，因此不能写“比强基线更省/更优”。

## 5. 解释与边界

- 预注册 Q2 PASS 的意义：在 H63 的 6 参数接口失败后，给 LLM **直接逐期订货动作 + 每 5 期带观测反馈**，它第一次在本世界 seed42 上超过了预注册的零 token 基线 B\*（+11.16%），Oracle gap 15.32%。这是值得继续验证的**正 pilot 信号**。
- 仍不是“告警才唤醒”：H64 是每 5 期固定重规划（always-on 式轮询），不是异常触发；也不证明“模型退场后世界继续演化”的净收益。
- 边界：n=1 seed；合成库存世界；6 次 `deepseek-flash` subagent，prompt 限定不用工具（session 实测 0 tool）但非硬隔离；无独立复核者（预注册 n=1 pilot 未派）；block0 曾中断 8 小时并恢复；未与公开强基线做同预算/同信息层对照。
- 按预注册：Q2 PASS → 下一步可做多 seed/同协议确认与更强基线配对；Q2 FAIL 的停止规则不适用。

## 6. 产物

- `PREREG.md`、`STATUS.md`、`RESULTS.md`
- 预定订单：`answers/block00.txt`…`block05.txt`
- 轨迹/状态：`state_t00.json`…`state_t25.json`、`replay_final.json`、`rollout_sS_seed42.json`（h63 中）
- 校验：`validate_final.py`、`answer-log-match.json`、`verify_answers.mjs`、`cost-evidence.json`、`b0_times.mjs`
- 对照：`compare_agents.py`、`compare_seed42.py`；官方 caches 在 `../h63-invmgmt-pilot/ref/`
