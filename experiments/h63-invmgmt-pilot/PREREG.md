# H63 预注册：gym-invmgmt 单场景端到端预算 pilot（便宜常驻 vs 静态 LLM 策略 vs 告警唤醒 LLM 策略）

> 写于 2026-12-27 00:0x Asia/Shanghai，在 LLM 调用之前；已先完成并见到的只有确定性基线复现与参数族 cheap probe（下）。n=1 场景 + 1 seed，只是 pilot，不声称五维通过/净收益。

## 1. 冻结世界

- `CoreEnv(scenario="network", demand_config={"type":"combined_chaos","effects":["trend","seasonal","shock"],"base_mu":20,"use_goodwill":False}, num_periods=30, backlog=False)`，seed 42。
- 对应官方场景 `A_Core|base|trend+seasonal+shock|GW:False|BL:False|MARL:False`，官方 canonical seed 42。
- gym-invmgmt 0.2.1；本机用 `.venv-tsbad312` 的 Python 3.12.10 + 解包 wheel 的 `deps/`（numpy 1.26.4 / scipy 1.14.1）；官方 agent 代码原样取自 `r2barati/gym-invmgmt-paper@main`（见 `ref/`）。

## 2. 已确认的确定性基线（LLM 调用前）

| 策略（零 LLM token） | seed 42 profit | 官方发布值（per-seed cache / merged） | 否 |
|---|---:|---:|---|
| sS blind（官方 `SSPolicyHeuristicAgent`） | 1466.6098828529919 | per-seed 1466.609882852992（差 2.3e-13） | 本地复现 |
| Newsvendor blind | 1431.510873824372 | per-seed 1431.510873824372（差 0） | 本地复现 |
| B_PaperReplication 对照 sS/Newsvendor seed42 | 757.5132070651588 / 778.6162198709312 | 逐位一致 | 本地复现 |
| ORACLE（官方 cache，perfect-information 上界） | 2039.41 | merged Oracle_Profit 2067.2379（10 seed 均值） | 引用官方 |
| 官方 LLM-Policy-C（Qwen2.5-1.5B 本地，每 episode 查 1 次；参数族） | 1125.7477510118597 | per-seed cache 同 | 引用官方（非本 run） |
| 确定性“默认回退参数”base-stock 控制器（LLM-Policy-C 无输出时的默认 6 参数，整 episode 30 期） | 1553.6999051881614 | 非官方单列值（我们自己跑的 cheap probe） | cheap probe |
| 同上但从 t=16 起切换（前 16 期 sS） | 1495.6161096903672 | 非官方（cheap probe） | cheap probe |

- 参数族 cheap probe 另见 `probe_param_small.py` 输出（hi_all 1073.83、hi_dm 1145.93、hi_z 1519.96、mod_up 1457.89、low 1245.32，仅作可行性探针，不作主要基线）。
- 官方 `ref/bench_Oracle.csv` seed42 Oracle profit = 2039.41（`compare_seeds.py` 输出）。
- 主对比的 cheap always-on 基线 **B\* = max(1466.6099, 1553.6999) = 1553.6999051881614**（确定性默认参数 base-stock，零 token）。
- Oracle gap（相对 B\*）= 2039.41 − 1553.70 = 485.71。

## 3. 臂（每个臂只跑一次；确定性，无重复抽样）

- **B0 / B\***：确定性策略，整 30 期；见上。
- **L0 = 静态 LLM 策略（t=0 一次性）**：fresh subagent 仅拿到静态世界描述 + 6 参数模式与取值域，无任何观测历史（此时也确无历史）；返回 6 参数 → 由官方 `LLMPolicyAgent.get_action` 代码（同一参数族、同一状态估计）在 t=0..29 执行。1 次 LLM 调用。
- **L1 = 告警唤醒 LLM 策略**：先跑确定性 sS blind；可观测监视器（冻结）：每期观测到总实现需求 D_t 后，若 `D_t ≥ 1.8 × D_{t−1}` 即告警。在 seed 42 上该监视器仅在 t=15 触发（D_15=63.0 vs D_14=29.0，2.17×；见 `rollout_sS_seed42.json` 的 alarms_t=[15]）。告警在 t=15 结束后被看到，于是 **t=16 开始时**唤醒一个 fresh subagent：给同一静态描述 + 冻结的有界状态包（`packet_L1_wake.json`，含最近 10 期总需求、0–15 期 reward、累计 reward 407.14、累计未满足需求 220.73、t=15 末总在手库存 831.34、告警理由）。它返回 6 参数 → 从 t=16 起用官方 `LLMPolicyAgent.get_action` 参数族控制器执行到 t=29。1 次 LLM 调用（若监视器不触发则 0）。
- **L1-ctrl = 无 LLM 的同点切换对照**：前 16 期 sS，t=16 起切换到**默认 6 参数**控制器，不调用 LLM（1495.6161）。
- **参考（外部，非本 run）**：官方已发布的 LLM-Policy-C（Qwen2.5-1.5B，一次性 LLM 策略）= 1125.7478。

## 4. LLM 接口与盲态边界

- 两个臂各派一个全新 `subagent`（不做 fork），prompt 只含该臂应见的文字：静态世界描述（网络拓扑/成本/提前期/初始库存/需求特征）、参数模式、时间与观测包。prompt 明确要求“Do not use tools; return only JSON”。
- 这不等于硬隔离（子 Agent 与本机同权限，仍可读工作区）；审计按“prompt 中未见隐藏标签/未来需求值”记录，不声称执行层盲态。
- 解析：从 final 文本取第一个 `{...}`（regex DOTALL）并 json.loads；缺键或越界则按官方 `LLMPolicyAgent` 的默认值补齐/夹到边界并记 parse_failure；原始 final 文本存档。

## 5. 判据（预注册，先看结果也按此判定）

- **Q1 复现**：本地 sS/Newsvendor 与官方 per-seed cache 在 seed 42/123 上逐位或 ≤1e-9 一致 → 已 PASS（见第 2 节）。
- **Q2 唤醒策略加值**：L1 profit ≥ B\* × 1.01（= 1569.2369，即至少比最强零 token 基线高 1%）**且** L1 profit > L1-ctrl（1495.6161，切换本身不能解释）→ PASS（正向 pilot 信号）；否则 FAIL。
- **Q3 静态 LLM 参考**：记录 L0 profit 与是否 ≥ B\*、≥ 官方 LLM-Policy-C；不单独作为总判定。
- **Q4 成本观测**：记录每次 subagent 的墙钟（调用→final 返回）与可观测 token usage（来自 session logs；不可读则写“不可读”）；与 L1 的 LLM 调用次数。**不把 token 折算成美元/净收益**，n=1 不报净收益。
- 若 Q2 PASS → 才值得下一步做多 seed/多场景同预算确认与更强基线；若 Q2 FAIL → 这个“告警→LLM 选参数”的唤醒机制在本场景无正证据，不把它说成可行。

## 6. 预算/停止线

- 仅 2 个 subagent（L0、L1 各 1），不复跑；单个 prompt ≤ ~1.2KB 文本（不含 system）；不派额外验证者（n=1 pilot 自证，之后若升级再独立复核）。
- 本步墙钟目标 ≤ 15 min；一旦 subagent 返回即解析并跑确定性重放（<1s）。
