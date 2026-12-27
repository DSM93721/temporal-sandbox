# H69 预注册：修正 monitor（趋势残差 + 均值比）在第三批全新盲测 seeds 8201–8206 上重测；由低上下文 coordinator subagent 端到端执行脚本

> 2026-12-27 10:3x Asia/Shanghai，LLM 调用前写。H68 的趋势残差 monitor 在 6 个盲测 seeds 上 6/6 超 B\*（mean +10.84%），但 8105 在 t=14 提前 1 期报警（z14=2.137>2.0，D14=52）。本轮在**已见 16 个 seeds**（10 canonical + H68 的 8101–8106）上把条件收紧，再在**第三批全新盲测 seeds 8201–8206**上盲测；并以一个 fresh **coordinator subagent**（低上下文新会话）执行 `blind_run.py`→派 reader subagent→`blind_finalize.py`→回传摘要，实测父层 token 是否下降。

## 1. 世界与基线

- 同 H64–H68：gym-invmgmt 0.2.1，`CoreEnv(scenario="network", demand_config={"type":"combined_chaos","effects":["trend","seasonal","shock"],"base_mu":20,"use_goodwill":False}, num_periods=30, backlog=False)`。
- 开发/校准 seeds（已见）：42,123,456,789,1011,2022,3033,4044,5055,6066（H67 之前）+ 8101–8106（H68 盲测，现已见）。
- **盲测 seeds（本轮前未跑任何 policy/LLM、未看 D）：8201, 8202, 8203, 8204, 8205, 8206**。
- 基线：零 token 常驻 B\*（默认 6 参数 base-stock 全 30 期）；每 seed 由 `blind_run.py` 现算。

## 2. Monitor（H68 规则 + 均值比条件；在 16 个已见 seeds 上定阈值）

- t=8..29（前 8 期 warm-up）：同 H68：前 6 期 OLS 一步预测 F_t；expanding 残差得 σ_t=max(sqrt(Σe²/3),3.0)；z_t=(D_t−F_t)/σ_t。
- 报警条件（收紧）：**`z_t ≥ 2.0` 且 `D_t ≥ 45` 且 `D_t ≥ 1.4 × mean(D[max(0,t−5)..t−1])`**。
- 依据（16 个已见 seeds；`.tmp/monitor2_search.py`）：H68 规则下 8105 在 t=14 首报（z=2.137）；加 1.4×均值比后 t=14 的 D=52 < 1.4×41.75=58.45，被抑制，t=15（D=86，z=3.42）成为首报。**收紧后 16/16 个已见 seeds 的首次报警全部为 t=15**；z15∈[2.01,6.68]（8104 z15=2.01 贴近阈值）。
- 每 episode 只在第一次报警唤醒一次：s=t_alarm+1，fresh reader subagent 读自己的 prompt 文件并返回 `{"orders":[[11 numbers]×5]}`；clip 到 [0,3100] 直接执行；非法→该 5 期回退 B\* 控制器并记 fallback；之后 B\* 继续到 30 期。无 alarm → W=B\*。

## 3. 低上下文 coordinator 执行（新会话）+ 脚本

- 父代理只派 **1 个 fresh coordinator subagent**（description `H69 blind coordinator`），prompt 告诉它：在 `h69-invmgmt-wake-blind2/` 运行 `blind_run.py`（生成 plan/prompts）→ 对每个有 wake_start 的 seed 用 subagent 工具派一个 fresh reader，prompt 仅一行要求读取该 seed 的 `prompts/seed<k>.txt` 并只返回 JSON →把返回文本写到 `answers/seed<k>.txt` →运行 `blind_finalize.py`→只回传紧凑 JSON 摘要（plan 的 seed/B\*/first_alarm/wake_start、results overall 与逐 seed W/gain、错误若有）。
- coordinator 不能改脚本/阈值/seeds/答案；不得做额外实验。若 coordinator 无 subagent 工具或派发失败，它须报告失败，父代理不得静默改走自己的长上下文重跑（会另记为带缺陷）。
- `blind_run.py` / `blind_finalize.py` 为确定性 Python，0 LLM token；reader 的 prompt 是文件，父/协调者只传短句（读路径）。

## 4. 判据

- **Q1 可行性**：触发唤醒的 seeds 全部 JSON 合法、5×11、[0,3100] 界内、无 fallback；每个 reader 只 read 自己的 prompt（从 session log 核对）。
- **Q2 盲测泛化**：6 个盲测 seeds 中 **≥4 个 W_s>B\*_s** 且 6 seed 平均相对增益 **≥+1.0%** → PASS。
- **Q3 Monitor 纯度**：报告 6 个盲测 seeds 的首次报警是否都在 t=15；若有早报/漏报，照实报，不改规则。
- **C1 低上下文成本（新子目标）**：本轮父代理在 `rel_metrics` 的增量（相对上一 turn 结束 23,042,879 快照）**< 6.1M tokens（H68 父增量 12,213,013 的 50%）** → PASS；并分别报 coordinator 自身 + 它派出的 reader 的 session log tokens（子树成本）。若父增量未降 → FAIL，如实说明。
- 成本报告：父增量用同一 session 的 `rel_metrics` 前后累计差；coordinator 子树用 session logs（label=H69 blind coordinator 的 session 及其 children）求和。

## 5. 预算与停止线

- 1 个 coordinator + ≤6 个 reader（用 subagent 并行），预计子树 ~0.5–1.5M tokens；父代理仅 1 次派活 + 1 次收结果 + 1 次 rel_metrics 快照。
- 不重试、不换 seeds、不调阈值；中断只报部分。
- 完成后写 `RESULTS.md` 与 LAB；不自动发布。
