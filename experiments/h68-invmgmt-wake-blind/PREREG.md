# H68 预注册：趋势残差变点 monitor（10 个开发 seed 设计/校准）→ 6 个全新盲测 seed 的告警唤醒 + 脚本化编排

> 2026-12-27 10:3x Asia/Shanghai，LLM 调用前写。H67 的“均值比”monitor 在训练 seeds 只在 t=15 报警，但在 fresh 2022/5055/6066 首次报警 t=4/7/3（早报）。本轮在 **10 个已见 canonical seeds** 上重新设计趋势残差 monitor（只用确定性需求序列 D，无 LLM），然后在 **6 个从未使用过的盲测 seed [8101, 8102, 8103, 8104, 8105, 8106]** 上先固定规则再跑告警唤醒。同时把状态包/提示词/校验/汇总脚本化，以降低父代理的重复输出与步骤。

## 1. 世界与基线

- 同 H64–H67：gym-invmgmt 0.2.1，`CoreEnv(scenario="network", demand_config={"type":"combined_chaos","effects":["trend","seasonal","shock"],"base_mu":20,"use_goodwill":False}, num_periods=30, backlog=False)`。
- 开发 seeds（仅用于 monitor 设计与校准）：42, 123, 456, 789, 1011, 2022, 3033, 4044, 5055, 6066（10 个 canonical；它们的 B* / D 已有记录）。
- 盲测 seeds（本轮前从未跑过任何 policy/LLM，从未看过 D）：**8101–8106**。
- 零 token 常驻基线 B\*：默认 6 参数 base-stock 全 30 期（同上批）；Oracle 用同 seed 的 perfect-information 上界需现算或引用——本轮先跑 B\* 与 Oracle 可后补；主判据只用 B\*。
- 公开强基线（PPO-MLP 等）的 per-seed 数字只在 canonical seeds 有 cached；盲测新 seeds 无公开 per-seed 对照，只报 W vs B\*、Oracle gap（若可计算）。

## 2. 新 Monitor（趋势残差变点；在 10 个开发 seeds 上定阈值，未看盲测 D）

对 t = 8..29（前 8 期 warm-up 不报警）：
1. 取 t 之前 6 期 y = D[t−6..t−1]；OLS 拟合 y_i = a + b·i（i=0..5），得一步预测 F_t = a + 6b。
2. 残差尺度：对 i=2..5 做 expanding OLS（用 y_0..y_{i−1} 预测 y_i），得 4 个一步残差 e_i；`σ_t = max(sqrt(Σ e_i² / 3), 3.0)`。
3. `z_t = (D_t − F_t) / σ_t`；若 **`z_t ≥ 2.0` 且 `D_t ≥ 45`** 则报警。每 episode **只在第一次报警时唤醒一次**：s = t_alarm + 1，LLM 接管 t=s..min(s+4,29)；之后回 B\*。若无报警 → 无唤醒，W=B\*。
- 阈值依据（仅开发 seeds）：10 个开发 seeds 中 t=15 前的最大 z = **1.62**；t=15 的 z ∈ **[2.52, 6.68]**；2.0 严格位于两者之间（距早报上界 +0.38、距最小冲击 +0.52）。D_t≥45 绝对下限排除低基数。
- 在 10 个开发 seeds 上，此规则全部在 t=15 首次报警（另有 5055 t=26、6066 t=29 的后续报警被“只唤醒第一次”忽略；见 `dev_monitor_c_detail.py` 输出）。

## 3. 协议：脚本化状态包/提示词 + subagent 只读自己的 prompt 文件

- 本轮 `blind_run.py`（确定性 Python）对每个盲测 seed：
  1) rollout B\* 得 D、状态轨迹；2) 用 §2 规则得首次 alarm 与 wake start s；3) 生成该 s 时的可观测状态包（字段同 H64–H67：最近 ≤5 期总需求/reward、累计 reward/未满足需求、节点在手 1–6、链接在途 0–10、unmet_last_period）；4) 把完整指令（静态网络描述 + 状态包 + 要求返回 `{"orders":[[11 numbers]×5]}`）写到 `prompts/seed<seed>.txt`，并把计划写 `plan.json`。
- 父代理不再逐字写/发长 prompt：每个有 alarm 的 seed 派 1 个**全新 subagent**，prompt 仅一行：要求它用 read 工具只读自己的 `prompts/seed<seed>.txt`，按文件指令回答，返回仅 JSON（不读其它文件、不用其它工具）。因此 subagent 会有 1 次 read 工具调用（与之前 0 tool 的差别已在 session log 中审计）。若某 seed 无 alarm，不发调用。
- 收到 answer 后存 `answers/seed<seed>.txt`；`blind_finalize.py` 统一校验（JSON 合法、5×11、界内）并重放：B\* 前 s 期 + 该 5 期 LLM 订单 + B\* 余下期，算 W、Oracle gap、block subtotal、fallback 次数。非法答案→该 5 期改由 B\* 默认参数控制器执行并记 fallback。

## 4. 判据

- **Q1 可行性**：所有触发的盲测 seed 的唤醒块 JSON 合法、5×11、[0,3100] 界内、无 fallback；记录 alarms/first alarm/wake start、工具事件（应为 1 次 read）、usage 缺失数。
- **Q2 主判据（盲测泛化）**：在 6 个盲测 seeds 中，**至少 4 个满足 W_s > B\*_s**，且 6 seed 平均相对增益 ≥ +1.0% → PASS；否则 FAIL。无 alarm 的 seed 记 W=B\*（不算 W>B\*）。
- **Q3 次要**：逐 seed 报 alarms、wake start、W、B\*、相对增益、Oracle gap（若计算）、block subtotal；子会话 tokens/span；`rel_metrics` 父代理本 turn token 快照（与 H67 10.83M 对比）；状态包生成耗时。
- **Monitor 纯度**：报告盲测 6 seeds 的首次 alarm 是否都在 t=15（冲击后）或出现早期误报/漏报；如出现，照实披露，不事后改规则。

## 5. 预算与停止线

- 最多 6 个 fresh subagent（每个盲测 seed 若有 alarm 各 1），预计 ~3–4×10^5 子 tokens、~15–20 min 子 span；父代理目标显著低于 H67 的 10.83M（通过脚本化 prompt/校验/汇总、缩短父步骤）。
- 盲测 seed 只跑一次（每 seed 单次唤醒、无重试）；不换 seed、不调阈值；若中断只报部分，不补判 PASS。
- 完成后写 `RESULTS.md` 与 LAB；不自动发布。
