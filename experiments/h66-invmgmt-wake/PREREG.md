# H66 预注册：告警触发唤醒（B\* 常驻，仅需求 burst 报警后唤醒 LLM 接管接下来 5 期）

> 2026-12-27 09:3x Asia/Shanghai，LLM 调用前写。H64/H65 已确认：每 5 期固定轮询的 LLM 订货规划在 seed 42/123/456/789 上对零 token 基线 B\* 增益 +11.16%/+20.41%/+3.43%/+17.38%（4/4 过 1.01×B\* 门槛）。但那是从 t=0 起的固定轮询，不是“模型退场、异常才唤醒”。H66 用同一状态包/动作接口测**告警触发唤醒**：B\* 常驻管理每一期，只有 monitor 报警时才叫 fresh LLM 接管其后 5 期，然后回到 B\*。

## 1. 冻结世界与基线

- 世界同 H64/H65：gym-invmgmt 0.2.1，`CoreEnv(scenario="network", demand_config={"type":"combined_chaos","effects":["trend","seasonal","shock"],"base_mu":20,"use_goodwill":False}, num_periods=30, backlog=False)`；seeds 42、123、456、789。
- 便宜常驻基线 B\*（零 token，确定性默认 6 参数 base-stock，全 30 期）：seed42 **1553.6999**、seed123 **1446.5663**、seed456 **1534.6157**、seed789 **1415.5528**（`baselines_deterministic.json`；seed42 同 H63）。
- 需求 D_t 由环境给定（use_goodwill=False，策略不能改变 D），所以 alarm 时刻与策略无关。

## 2. Monitor 与唤醒规则（预注册，不在看结果后调）

- Monitor：每期结束后观测总实现需求 D_t；若 `D_t ≥ 1.8 × D_{t−1}`（t=1..29）则报警（同 H63 的规则）。在 B\* rollout 上算得 alarm 时刻：
  - seed 42：t=[15]
  - seed 123：t=[3, 15]
  - seed 456：t=[2, 15]
  - seed 789：t=[1, 3, 15]
  （123/456/789 的早期 alarm 是低基数小计数波动触发的，本协议照单接受、不事后调阈值；在结果里如实报告为 monitor 的早期误报/早醒。）
- 唤醒时刻 s = alarm 时刻 + 1（LLM 在 t=s 开始前收到状态包，决定 t=s..s+4 的订单）。若某次 alarm 的 s 落在前一个唤醒块的 5 期内，则忽略它（本批无此情形）。每个唤醒块内 monitor 暂停；块结束后 B\* 恢复并恢复监控。
- 每个唤醒块：1 个**全新** subagent，prompt 与 H64/H65 完全同构（同静态 11 链接/成本/初始库存/需求描述；状态包为 `wake_state.py <seed> <s>` 产出的当时可观测状态，含前面唤醒块的实际结果）；返回 `{"orders":[[11 numbers]×5]}`；clip 到 [0,3100] 直接执行；非法→该块改为 B\* 默认参数控制器执行并记 fallback。prompt 禁用工具；事后从 session log 查 tool 事件=0。
- 预期唤醒块（共 7 次调用）：seed42 s=16（1 次）；seed123 s=4、16（2 次）；seed456 s=3、16（2 次）；seed789 s=2、16（2 次）。

## 3. 判据

- **Q1 可行性**：7 个唤醒块全部 JSON 合法、5×11、数值在 [0,3100]、无 fallback；7 次 subagent 调用完成、0 tool 事件（prompt 限定）。
- **Q2 主判据（唤醒加值）**：记 W_s 为 seed s 的全期利润。**至少 3/4 seeds 满足 W_s > B\*_s，且 4 个 seed 的平均相对增益 mean(W_s/B\*_s−1) ≥ +1.0%** → PASS；否则 FAIL。
- **Q3 次要对照**：逐 seed 报 W_s vs B\*_s、Oracle gap、与 H64/H65 的固定轮询 LLM 规划 P_s（42 1727.01、123 1741.86、456 1587.23、789 1661.53）对比；报 tokens/墙钟；若 W_s 明显低于 P_s，说明价值来自“早期/连续调用”而不是“告警后唤醒”。
- 不把 Q2 PASS 写为净收益/五维通过；n=4 seeds、合成世界、prompt 限工具非硬隔离、无独立复核者。

## 4. 预算与停止线

- 7 个 fresh subagent（每个 prompt ≤ ~2.5KB 文本）；估计 ~3.5×10^5 tokens、wall ~10–20 min。
- 不重试、不换 seed、不加 alarm、不调门槛；中断则只报已完成部分，不补判 PASS。
- 完成后写 `RESULTS.md` 与 LAB（研究/B 账本）；不自动发布 GitHub。
