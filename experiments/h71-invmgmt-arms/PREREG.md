# H71 PREREG — invmgmt 三臂共享回答盲测（scheduled_only / event_only / hybrid）

**状态：冻结。** 本文件由 `H71 prereg builder` 在盲跑前写定；`blind_run.py` 会把本文件的 sha256 记入 `plan.json`，`blind_finalize.py` 会重算并比对，盲跑后任何改动都会拒绝评分。父审阅本文件后才派 fresh coordinator。

## 0. 角色声明（准确）

- `H71 prereg builder`（本角色，低 token 预算）：实现 `h71_arms.py` / `blind_run.py` / `blind_finalize.py` / `extract_cost_h71_all.mjs`、离线合成单测 `test_h71.py`、`seed_audit.py` 与 `seed_audit.json`，并写定本 PREREG。**未运行任何 8401–8406 环境、rollout、reader 或 LLM 调用，未运行盲脚本 main()**。
- fresh coordinator（父在冻结后派出）：运行 `blind_run.py` 计算六种子 B*/D/z/三臂计划，按本文件派 fresh readers，收原始答案，运行 `blind_finalize.py`，最后运行成本提取。
- fresh readers：每个唯一 `(seed, wake_start)` 状态恰好 1 个，只回答自己的 prompt；不重试、不看其他状态或结果。
- fresh verifier（盲跑后）：有界复核——重读原源、重算关键数值、找反例；不参与 reader，不改答案。
- 父/root：审阅冻结、派活与预算；root 成本另用 `rel_metrics` 增量，不并入子会话明细。

## 1. 目的与判据

合成 **n=6 pilot**（`gym_invmgmt 0.2.1`，H63/H70 冻结依赖栈与设置）。问题：把固定 `t=15` 审计换成事件触发，能否提升或持平？三臂同 seed 对照；同一状态键的臂**共享同一份回答字节**，以隔离“看到的问题不同/重复模型噪声”。

- **Q2（每臂独立，规则同 H70）**：`n_valid == 6` 且 `n_beat >= 4` 且未四舍五入的 `mean_gain_pct >= +1.0`。每臂分别报告 `Q2_pass`，不合并三臂、不做事后择优。
- **Q3（事件通道增量，描述性）**：只有**至少 2 个 seeds 有可执行的首个事件 `first_actionable < 15`**，且这些 seed 上 `hybrid` 相对 `scheduled_only` 的平均相对利润差严格 `> 0`，才标 **`event 通道有正增量信号`**；否则一律 `not_supported_or_insufficient`。不得据此称“纯事件有效”。
- 无早期事件时三臂关系由构造共享决定，**不能**当作独立证据或统计显著性；`event_only` 在 `t>=16` 的晚事件取胜不满足 Q3，也不是纯事件效果。
- **不测**：Oracle、公开强基线、净收益（美元或收益）、五维评估。

## 2. 冻结常量

- `SEEDS = [8401, 8402, 8403, 8404, 8405, 8406]`（新盲 seeds；冻结前 `seed_audit.json` verdict=`clean`，见 §8）。
- 环境栈：`../h63-invmgmt-pilot/deps` 与 `ref` 中的 `gym_invmgmt 0.2.1`（`CoreEnv`、`LLMPolicyAgent`、`BaseHeuristicAgent`），与 H70 相同。
- `KW = dict(scenario="network", demand_config={"type": "combined_chaos", "effects": ["trend", "seasonal", "shock"], "base_mu": 20, "use_goodwill": False}, num_periods=30, backlog=False)`。
- `DEFAULT = {"demand_multiplier": 1.0, "safety_z": 1.0, "order_cap_fraction": 0.35, "retail_multiplier": 1.0, "distribution_multiplier": 0.8, "factory_multiplier": 0.6}`。
- **B\***：`make_agent`（H70 同款 `LLMPolicyAgent` + `BaseHeuristicAgent.__init__(is_blind=True)` + `DEFAULT` 参数）在 `CoreEnv(**KW)` 上 `reset(seed)` 后跑 30 期；`rollout_baseline` 的两次 rollout/快照重建、利润 `sum(env.P[:env.period,:])`、需求 `D`（`sum(env.D[:30],axis=1)`）、`U` 全部逐字复刻 H69/H70 版本。每个 seed 一个 B*，三臂共用；`W` = 30 期 `env.P` 总和；`gain% = 100*(W/B* - 1)`。
- **STATIC prompt / 动作界 / 状态包**：`STATIC`、`KW`、`DEFAULT` 与 H70 `blind_run.py` 的 AST 严格相等（离线测试已断言）；`state_packet(base, s)` 逐字复刻 H70（只看截至 `s-1` 期已实现信息，无未来）。订单固定 **5 期 × 11 链**，每格为 JSON 有限数字且 `∈ [0, 3100]` 闭区间，链序 0..10。
- **事件扫描（H70 冻结规则，无均值比条件）**：记录窗口 `t=8..29`；只用前 6 期 `y=D[t-6:t]`；OLS 一步预测 `pred`（`ols_pred(y)`）；扩张残差 `r_i = y[i] - ols_pred(y[:i])`，`i=2..5`（4 个）；`sigma = max(sqrt(sum(r_i^2)/(4-1)), 3.0)`；`z=(D[t]-pred)/sigma`；**alarm 当且仅当 `z >= 2.0` 且 `D[t] >= 45.0`**（两端含等号）；`means/ratio filter = None`。`D` 取 B* rollout 的逐期总需求（不四舍五入；存入 `plan.json` 展示用 `D` 保留 1 位小数，`z` 行为全精度）。
- **窗口**：可执行 `t ∈ [8, 24]`；`t=25..29` 的事件仍写入 `all_events`，但来不及执行完整 5 期，不算 actionable、不唤醒。

## 3. 三臂定义（同一 seed）

| arm | 触发 | wake_start `s` | trigger_kind | 状态键 | 用回答的期 |
|---|---|---|---|---|---|
| `scheduled_only` | 固定 `t=15` 审计 | 16 | `scheduled` | `<seed>_16` | 16..20（5 期） |
| `event_only` | 最早 actionable 事件 `t∈[8,24]`；无则**不唤醒** | 若存在：`t+1 ∈ [9,25]`；否则 `None` | `event`；无则 `none` | `<seed>_<t+1>`；无则 `None` | `s..s+4`（恰 5 期）；无则无（30 期 B*） |
| `hybrid` | 若 `first_actionable` 存在且 `<= 15`：用该事件；否则 `t=15` scheduled | `t+1`（事件）或 16（scheduled） | `event` 或 `scheduled` | 同 `event_only` 或 `<seed>_16` | `s..s+4` |

- `hybrid` 的 `wake_start` 恒 `<= 16`；`t=15` 的 hybrid 是 `trigger_kind=event`、`trigger=15`、`wake_start=16`、状态键 `<seed>_16`。
- `event_only` 无可执行事件：`trigger=None, wake_start=None, trigger_kind=none, state_key=None`，按构造 **30 期 B\***，`W=B*`、`gain_pct=0.0`、`beat_Bstar=False`、`valid=True`（不算 beat）。
- “early” 严格指 `first_actionable < 15`；`t=15` 事件 actionable 但**不 early**。

## 4. 共享回答隔离机制

- 状态键 `state_key = "<seed>_<s>"`；一个唯一状态 = `(seed, wake_start)`。命名：`prompts/seed<k>_s<s>.txt`、`answers/seed<k>_s<s>.txt`、`states/seed<k>_s<s>.json`（k 如 8401，s 如 16）。
- **每 seed 必有 `<seed>_16`（scheduled_only 用）**；若 `first_actionable=t` 存在且 `t+1 != 16`，再加 `<seed>_<t+1>`。故每 seed 1–2 个状态，**最多 12 个 fresh readers**。`t=15`、无事件、或 `t=16..24` 时都不新增 `s=16` 状态。
- `used_by` 关系（写出全部臂，便于审计）：
  - early `t<15`：`<seed>_<t+1>` = `[event_only, hybrid]`；`<seed>_16` = `[scheduled_only]`。
  - `t=15`：`<seed>_16` = `[scheduled_only, event_only, hybrid]`。
  - 晚事件 `t=16..24`：`<seed>_16` = `[scheduled_only, hybrid]`；`<seed>_<t+1>` = `[event_only]`。
  - 无 actionable 事件（含仅 25..29 有事件）：`<seed>_16` = `[scheduled_only, hybrid]`；event_only 无状态。
- 每个唯一状态只派 **1 个 fresh reader**，只生成一份 prompt、一份 answer；所有需要同一状态键的臂**逐字节重用同一答案**。不得对同 `(seed, s)` 调两次模型。
- Prompt 仅含 `s-1` 期结束/`s` 期开始的状态（`state_packet(base, s)` + H70 STATIC），不注入其他状态、答案、结果或未来信息。`s<=25` 保证 `s..s+4` 完整落在 30 期内。
- 答案传递：coordinator 把该状态的 prompt 原文 inline 交给 reader，reader **只**返回一个 JSON 对象；coordinator 把 reader 的最终回复原文写入对应 `answers/seed<k>_s<s>.txt`（不 trim、不修复、不抽取 markdown、不重试）。reader 失败/超时即记该状态失败，**不重试**。

## 5. Coordinator 运行契约

1. **先确认冻结**：父审阅；`seed_audit.json` verdict=`clean`；`tests/test_results.txt` 为 PASS。之后（且仅在之后）在 H71 目录用 bundled Python 运行 `blind_run.py`。
2. `blind_run.py`：若 `plan.json` 已存在（或 `prompts/`、`states/`、`answers/` 非空）拒绝重跑；否则计算 6 个 seed 的 B*、D、z 扫描（t=8..29）、`all_events`、`actionable_events`、`first_actionable`、`early_event`、三臂记录、`unique_states`，写 `plan.json`（含 `prereg_sha256`、`state_packets`）、`states/seed<k>_s<s>.json`、`prompts/seed<k>_s<s>.txt`，并确保空的 `answers/` 目录。**不做任何 LLM 调用。**
3. **派 readers**：按 `plan.json["unique_states"]` 顺序（按 seed、wake_start 排序）逐状态各派 1 个 fresh reader，label 以 `"H71 "` 开头（如 `H71 reader seed8401 s16`）。每次只给该 reader 自己状态的 prompt 原文/文件与“只返回 JSON”的指令；不给其他状态、答案、结果或本 PREREG 中的任何真实数据（此时也没有）。
4. **收答案**：读者最终回复原文写入 `answers/seed<k>_s<s>.txt`。缺失/非法不补、不重试、不抽取。
5. **终评一次**：运行 `blind_finalize.py`（若 `results_h71.json` 已存在则拒绝覆盖）。它校验 `PREREG.md` sha256、`plan.json` 结构/阈值/臂/状态一致性；对每个唯一状态**只读一次**原始答案、严格校验、合法则用 `CoreEnv.reset(seed)` + B* 代理重放一次（`t=s..s+4` 用原始订单矩阵行，其余 B*），要求 30 期且恰 **5 LLM + 25 B\***；随后把该状态的同一结果展开给 `used_by` 的各臂；写 `results_h71.json`。
6. **成本**：所有 H71 子会话结束后，父在 workspace 根运行 `node extract_cost_h71_all.mjs` → 生成 `cost_h71_all.json`（扫描所有 label 前缀 `"H71 "` 的子会话：builder/coordinator/readers/verifier/unclassified；逐角色 tokens、缺失 usage、重复 label/sessionId、合计与 target 对比）；root 另用 `rel_metrics` 终值。总门由父/协调者按 §7 核算。

## 6. 校验、计分与输出

**答案严格校验（不修复、不抽取、不裁剪、不重试）**
- 读取：仅 `answers/<stem>.txt` 原始文件，`utf-8-sig` 解码（只容忍文件头 BOM；JSON 解析前仅允许首尾空白）。
- 结构：恰为 JSON 对象；顶层键集合必须恰为 `{"orders"}`（多键、少键、变体、重复键均拒）；`orders` 恰 5 行、每行恰 11 个 JSON 数字；每个数字非 `bool`（`true/false` 拒）、非字符串/null/数组/对象，有限（`NaN`/`Infinity`/`-Infinity`/`1e400` 溢出/超大整数转 float 溢出均拒）；每个值 `∈ [0, 3100]` 闭区间（`-0.001`、`3100.0001` 拒；不裁剪）。
- 拒绝 markdown 围栏、前后说明文字、嵌入在数组/花括号/字符串中的 JSON、尾逗号、单引号、注释、双重编码；解析失败即 `profit=None, gain_pct=None, beat_Bstar=False, valid=False`，使用该状态的臂全部 invalid。`parse_orders` 只判形状/有限数；`validate_answer` 再加 `[0,3100]`（finalize 用后者）。答案不被改写。

**重放与有效臂**
- 触发臂有效 ⇔ 其唯一状态答案合法 且重放 30 期、源计数恰 `5 llm + 25 baseline`（`fallback` 恒不允许；`fallback=True` 不计 valid）。
- `event_only` 未触发臂由构造有效：`n_llm_steps=0, n_baseline_steps=30, profit=Bstar`。
- `n_valid` 统计以上两类有效臂结果；另报 `n_triggered_valid`、`n_untouched_valid`。

**每臂汇总（`results_h71.json["arms"][arm]`）**
- `n_valid`、`n_beat`（有效项中严格 `W > B*`；平局不算 beat）、`n_seeds=6`、`mean_gain_pct`、`median_gain_pct`、`Q2_pass`，另 `n_triggered_valid`、`n_untouched_valid`、`Q2_rule`。
- 收益以 `Decimal(str(float(profit))) / Decimal(str(float(B*)))` 计算 `gain% = 100*(W/B* - 1)`；均值/中位数只在 valid 项上算（valid 的未触发零收益计入均值）；展示保留 3 位小数；**Q2 用未四舍五入的 Decimal 均值与 `1.0` 比较**（例如显示四舍五入为 1.0 的 0.9996 仍失败）。`Q2_pass` 还需 `n_valid == 6`、`n_beat >= 4`。
- 三臂各判各的 Q2；不设跨臂合并门、不做多重比较校正声明。

**Q3 事件通道增量（`results_h71.json["Q3_event_increment"]`）**
- `early_event_seeds = [seed | first_actionable 是 int 且 8<=first_actionable<15]`。
- 对每个 early seed（`B*=B*_seed`）：
  `delta_pp(seed) = 100*(W_hybrid - W_scheduled_only)/B* = gain%_hybrid - gain%_scheduled_only`（全精度；单位：百分点）。
  `mean_delta_pp = 对 early seeds 的 delta_pp 算术平均`。
- `status = "event 通道有正增量信号"` / `positive_signal=True` **当且仅当**：`n_early >= 2` 且每个 early seed 的 `hybrid` 与 `scheduled_only` 条目都 valid，且 `mean_delta_pp > 0`（严格）。允许个别 seed 为负：只要均值 >0 即为正信号；均值恰为 0 不是正信号。任一 early seed 比较臂 invalid ⇒ `missing_or_invalid` 非空且 `not_supported_or_insufficient`。
- 否则 `status="not_supported_or_insufficient"`, `positive_signal=False`。Q3 是描述性 pilot 信号，不是显著性或纯事件效果证明。

**`results_h71.json` 顶层结构（键名冻结）**
`experiment="H71"`、`prereg_sha256`、`seeds`、`arms_order`、`evidence_boundary`、`seed_results`（seed 字符串→`{seed,Bstar,D,all_events,actionable_events,first_event_alarm,first_actionable,early_event,arms}`；每臂→`{arm,seed,trigger,trigger_kind,wake_start,state_key,Bstar,profit,gain_pct,beat_Bstar,valid,fallback,n_llm_steps,n_baseline_steps,block_subtotal,error,answer_path}`）、`unique_states`（每状态→`{state_key,seed,wake_start,used_by,prompt_path,answer_path,valid,error,profit,block_subtotal,n_llm_steps,n_baseline_steps,order_summary}`）、`arms`（三臂汇总）、`early_event_seeds`、`n_early_event_seeds`、`unique_state_count`、`shared_keys`（`used_by` 至少 2 臂的状态键）、`Q2_pass_by_arm`、`Q2_any_pass`、`Q3_event_increment`（`status,positive_signal,early_event_seeds,n_early_event_seeds,min_early_seeds_required,definition,per_seed_delta_pp,mean_delta_pp,missing_or_invalid,note`）、`C1`（说明，不在 finalize 内测量）。

## 7. 成本口径与停止规则

- **C1 总门** = `(root 终值 rel_metrics totalTokens − 4,327,967) + 所有 H71 子会话累计 totalTokens <= 6,100,000 tokens`。
- 分项目标：**builder/实现 ≤250,000**；**coordinator ≤900,000**；**全部 readers ≤1,000,000**；**verifier ≤350,000**；**root 增量目标 ≤1,500,000**。
- 子项超支或 usage 缺失照实报告；不得拿 root 单层当全成本或净省；不得以父增量/累计冒充净省。所有成本是 **token 累计**，非美元、非净收益。
- **任一 reader 失败不重试**；**总门超限即停止追加派活**。`cost_h71_all.json` 给出各角色 target/overTarget/withinTarget、missingUsage、重复与 unclassified；root 由父另报。
- builder 本角色停止线：累计 ≤250k tokens；接近 220k 时立即停止扩展并只回传已有产物与缺口。

## 8. Seed 审计、离线验证与证据边界（冻结前实测）

- **Seed 审计**（`seed_audit.py` → `seed_audit.json`）：扫描 `research-temporal-sandbox/experiments/` 下除本目录外 **596 个文本文件**（`.py/.mjs/.js/.json/.md/.txt/.csv/.yaml/...`，跳过 270 个非文本/缓存文件，但其路径名仍检查 8401–8406）。Python 用 AST（seed 命名赋值/注解/字典字段/关键字/调用/for/默认参数、列表常量、`range(...)` 覆盖），JSON 递归（含 `seed` 的键、按 seed 的 mapping 键），全部文本做字面量与 seed 名单块/行上下文扫描。解析告警 0。
  - **verdict = `clean`**：8401–8406 的 `seed_context` 命中 **0**、seed 范围覆盖命中 **0**、待人工复核 plain integer **0**。
  - 14 处数字字面出现全部是 `numeric_other`：12 处 `series_index`（TSB-AD taxi 测试分数行序号：CSV 6 处 + JSON 6 处，行号见审计文件）与 2 处 `mu = 8402.143477167638`（CSV/JSON 各 1 处，浮点均值）。**不是 seed、D 或 answer**。
  - 既往实验 seed 常量：H63 canonical `[42,123,456,789,1011,2022,3033,4044,5055,6066]` 加 `range(10000, ...)`、H68 `8101–8106`、H69 `8201–8206`、H70 `8301–8306`；均不覆盖 8401–8406。完整上下文/证据在 `seed_audit.json`（含 `occurrences`、`priorSeedProvenanceNearBand8000to8700`）。
- **离线验证**（`tests/test_results.txt`，由 `tests/run_offline_checks.py` 生成）：`py_compile` 6 个 Python 文件 PASS；`node --check extract_cost_h71_all.mjs` PASS（脚本**未执行**、未打开会话日志）；`unittest test_h71.py` **46 tests OK**（Parity 2、Trigger 11、Sharing 4、Answer 6、Scoring 9、Q3 9、ScriptSafety 5）；测试与检查过程中未导入 `gym_invmgmt`/`agents`/`gymnasium`，未重置环境、未跑 rollout、未调 reader/LLM。
- **冻结前无盲产物**：本目录不存在 `plan.json`、`results_h71.json`、`cost_h71_all.json`；`prompts/`、`states/`、`answers/` 不存在或为空。**未见/未跑盲种子 8401–8406**。
- **证据边界**：合成 n=6 pilot；无 Oracle、无公开强基线、无净收益、无五维；token 成本仅累计用量，非美元/净收益；Q3 为描述性且受共享回答构造约束。盲跑后任何偏离（改阈值、改 seeds、重跑、重试 reader、修答案）只能标为 post-freeze exploratory，不得称为本 PREREG 的通过结果。
