# H64 预注册：gym-invmgmt 块滚动 LLM 订货规划（带反馈、直接动作）能否超过零 token 基线 B*=1553.6999

> 2026-12-27 00:xx Asia/Shanghai，LLM 调用前写。上一轮 H63（告警→LLM 选 6 参数）Q2 FAIL：L1 1479.03 < B* 1553.70 且 < 无 LLM 同点切换 1495.62。本轮给 LLM 更丰富的动作与反馈：直接出每期 11 条链接的订货量，每 5 期重规划一次，共 6 块。n=1 seed，pilot。

## 1. 冻结世界（同 H63）

- `CoreEnv(scenario="network", demand_config={"type":"combined_chaos","effects":["trend","seasonal","shock"],"base_mu":20,"use_goodwill":False}, num_periods=30, backlog=False)`，seed 42；gym-invmgmt 0.2.1；Python 3.12.10 用 `.venv-tsbad312` + `h63-invmgmt-pilot/deps`。
- 参考基线（已确认，无需重跑）：B* 确定性默认参数 base-stock 全 30 期 = **1553.6999051881614**；sS blind 1466.609882852992；Newsvendor 1431.510873824372；Oracle 2039.41；官方 LLM-Policy-C(Qwen1.5B) 1125.7477510118597。

## 2. 臂：LLM 块滚动订货规划（P）

- 时间结构：6 块 × 5 期（t=0–4,5–9,10–14,15–19,20–24,25–29）。
- 每块开始派 1 个**全新** `subagent`（不复用前块上下文），输入：
  1) 相同静态世界描述（网络 9 节点/11 条订货链接及索引、提前期 L、转移价 p、初始在手、持有成本、30 期 lost-sales、需求有趋势/季节/可能正向冲击）；
  2) 该期开始时的**可观测状态包**：当前期 t、剩余期数、最近至多 5 期实现总需求与逐期 reward、累计 reward、累计未满足需求、各主节点在手 X[t]（节点 1..6）、各链接在途 Y[t]（11 条）；
  3) 要求只返回 JSON：`{"orders": [[11 numbers], ... 5 rows ...]}`，每数 0..3100（链接顺序 0..10），不解释不用工具。
- 收到后：解析、clip 到 [0,3100]、按行作为 t..t+4 的 11 维动作直接 `env.step`。若解析失败/形状不符 → 该块改由默认参数 base-stock 控制器（`LLMPolicyAgent.get_action`，同 B* 控制器）出动作，记 parse_failure；下一块仍继续问 LLM。
- 每块均是新 subagent，共 6 次调用；记录每块 tokens、墙钟（createdAt→末事件）与是否 tool=0。
- 盲态边界：给 LLM 的 prompt 只含静态世界 + 当块开始前已实现观测，无未来需求/标签/其他块输出；子 Agent prompt 限定不用工具（非执行层硬隔离，事后从 session logs 核实 tool 事件数）。

## 3. 判据

- **Q1 可行性**：6 块 JSON 全部可解析、形状 5×11、无越界（clip 前）；若某块失败，按 fallback 处理并报告失败块数。
- **Q2 主判据**：P 全 30 期 profit ≥ B* × 1.01 = **1569.236904240043** → PASS（称“静态参数族外，更丰富动作+反馈出现正向 pilot 信号”）；否则 FAIL。
- **Q3 报告**：P vs B*、sS、Oracle 2039.41、官方 LLM-Policy-C；逐块累计 profit 轨迹与每块 tokens/墙钟。
- **Q4 失败解释（若 FAIL）**：看 LLM 块输出是否明显低质/越界/不遵从（如全 0、超大订单）以区分“动作空间不够”与“LLM 不会做”。
- 决策规则：Q2 PASS → 下一步可对 B* 做同预算配对/多 seed 确认；Q2 FAIL → 在 gym-invmgmt 合成库存任务上停止继续给 LLM 加接口（除非有新的非参数化机制假设），转向其它任务/世界或先做失败归因。

## 4. 预算/停止线

- 6 个 fresh subagent（每块 1 个），单 prompt ≤ 2.5KB 文本；预计总 tokens ~1.5–3×10^5、墙钟 ~3–8 min。
- 不重试、不换 seed、不调判据；解析失败按预注册 fallback。不派额外复核者（n=1 pilot）。
