# H67 预注册：干净 monitor 的告警触发唤醒（全新 canonical seeds，B\* 常驻 + 首次真报警后单次 LLM 接管 5 期）

> 2026-12-27 10:2x Asia/Shanghai，LLM 调用前写。H66 的简单规则 `D_t ≥ 1.8×D_{t−1}` 在 seed 123/456/789 的早期低基数（13–22 单位）波动处误报（t=3/2/1），不是 t=15 的冲击。H67 预注册一个更干净的 monitor，并在 **6 个未用于任何 LLM arm 的 canonical seeds（1011、2022、3033、4044、5055、6066）** 上测试告警唤醒是否仍优于零 token 常驻基线 B\*。

## 1. 冻结世界与基线

- 世界同 H64–H66：gym-invmgmt 0.2.1，`CoreEnv(scenario="network", demand_config={"type":"combined_chaos","effects":["trend","seasonal","shock"],"base_mu":20,"use_goodwill":False}, num_periods=30, backlog=False)`；seeds **1011、2022、3033、4044、5055、6066**（canonical 顺序第 5–10 个；未被 H64/H65/H66 的 LLM arm 使用过）。
- 零 token 常驻基线 B\*（默认 6 参数 base-stock，全 30 期；`h65-invmgmt-multiseed/baselines_deterministic.json`）：1011→1541.3999、2022→1495.8448、3033→1545.4718、4044→1470.3392、5055→1538.0942、6066→1457.0092（精确值见该 JSON）。Oracle（`bench_Oracle.csv` per-seed）：1011→2084.88、2022→2073.55、3033→2063.37、4044→2173.62、5055→2121.22、6066→2059.88。
- 公开强基线（per-seed caches，上下文对照）：6 seeds 的 PPO-MLP 均 1895–1995、PPO-Transformer≈1900–2024、ST-PPO≈1894–2018、MSSP-I≈2024–2057，均远高于 B\*。

## 2. 新 Monitor（在 4 个训练 seed 42/123/456/789 上定义，未看 6 个新 seed 设计）

- 每期结束观测总实现需求 D_t（demand 与策略无关；use_goodwill=False）。
- 报警规则（只对 t≥1）：令 `m_t = mean(D[max(0,t−5) .. t−1])`（最近至多 5 期已实现需求均值）；当 **`D_t ≥ 45` 且 `D_t ≥ 1.5 × m_t`** 时报警。`45` 是约为早期需求上沿（训练 seeds 前 14 期最大 54、被后 5 期均值稀释的 1.5 倍约 55）的绝对下限；`1.5×` 是相对涨幅。
- **每 episode 只在第一次报警时唤醒一次**（之后 monitor 关闭）；唤醒起点 `s = t_alarm + 1`，fresh LLM 接管 t=s..min(s+4,29) 的订单（通常 5 期），之后回到 B\* 直到 30 期结束。若新 seed 在 30 期内没有报警 → 该 seed 无唤醒（W=B\*），照实记录。
- 为什么更干净（只用训练 seeds 的证据）：在 42/123/456/789 上，旧规则 `1.8×D_{t−1}` 的 alarm 是 42[15]、123[3,15]、456[2,15]、789[1,3,15]；新规则在训练 seeds 的首次 alarm 均为 **t=15**（真冲击后），早期 13–52 的低基数波动不触发（见 `probe_monitor.mjs` 输出）。

## 3. 唤醒响应协议（同 H66/H64/H65）

- 首次报警后 s=t+1 派 1 个全新 `subagent`，输入同 H64/H65 静态世界描述（11 链接/L/p/初始库存/持有成本/需求特征） + 该 seed 在 s 时的可观测状态包（`wake2_state.py <seed> <s>` 产出：最近 5 期总需求/reward、累计 reward/未满足需求、节点在手、链接在途）；要求只返回 `{"orders":[[11 numbers]×5]}`；clip 到 [0,3100] 直接执行；若非法→该唤醒块用 B\* 默认参数控制器执行并记 fallback。prompt 禁用工具；从 session logs 查 tool 事件=0、usage 完整。
- 预计 6 seeds 各 ≤1 次唤醒，共 ≤6 次 subagent 调用。

## 4. 判据

- **Q1 可行性**：所有触发的唤醒块 JSON 合法、5×11、[0,3100] 界内、无 fallback；记录 alarms/实际唤醒数、tool 事件、缺失 usage。
- **Q2 主判据**：6 个新 seed 中 **至少 4 个满足 W_s > B\*_s**，且 6 seed 的平均相对增益 `mean(W_s/B\*_s−1) ≥ +1.0%` → PASS；否则 FAIL。无报警的 seed 记 W=B\*（不满足 W>B\*）。
- **Q3 次要**：逐 seed 报 W、B\*、增益、Oracle gap、alarms/唤醒 s、与公开强基线（同 seed）对比；报子会话 tokens/span（含每次调用明细）；报 monitor 在 6 个新 seed 上的 alarms（是否只报一次、是否在 t=15 附近）。
- **成本口径**：子会话 token 来自 session log `assistant/message.usage` 求和；父代理编排 token 尝试从当前 parent session log 的 usage 增量另列（如不可得则明说不可得）；状态包生成是确定性 Python（~0.1s/seed，0 LLM token）；评估 0 LLM；强基线训练成本本轮未实测（只引用可核实的官方/代码数字，不把推理 Time_* 当训练成本）。

## 5. 预算与停止线

- 6 个 fresh subagent 上限（预计 ≤6），单 prompt ≤2.5KB 文本；预计 ~3×10^5 tokens、墙钟 ~15–25 min。
- 不重试、不换 seed、不调 monitor 阈值/不做可选停止；中断则只报部分，不补判 PASS。
- 完成后写 `RESULTS.md` 与 LAB；不自动发布 GitHub。
