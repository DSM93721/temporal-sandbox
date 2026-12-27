# H70 预注册：事件触发 + 有界沉默 watchdog 的混合唤醒（盲测 8301–8306）

> 2026-12-27 Asia/Shanghai，任何盲种子 rollout、答案读取或 LLM reader 调用之前冻结。机制由父级事先指定；本轮只运行一次，不调阈值、不换 seeds、不重试 reader、不修改答案。

## 1. 世界、基线、盲 seeds

- 复用 H69 的 **gym-invmgmt 0.2.1** 与默认 B\* base-stock，共 30 期；环境固定为
  `CoreEnv(scenario="network", demand_config={"type":"combined_chaos","effects":["trend","seasonal","shock"],"base_mu":20,"use_goodwill":False}, num_periods=30, backlog=False)`。
- 新盲 seeds 固定为 **8301、8302、8303、8304、8305、8306**。本轮开始前不看它们的 D、rollout 或答案。
- B\* = 默认 6 参数 base-stock 跑满 30 期、零 LLM 调用；其利润由 `blind_run.py` 现算。混合策略只把至多一个连续 5 期块交给 LLM，其余各期仍为 B\*。

## 2. 冻结机制（不得另搜阈值或改规则）

### 事件通道

- 对 `t=8..29`，令 `y_j = D[t-6+j]`（`j=0..5`），用这 6 个点对 `j` 做 OLS，在 `j=6` 的一步外推为 `F_t`。
- 对 `i=2..5`，用 `y_0..y_{i-1}` 的 OLS 在 `i` 处一步预测 `ŷ_i`，残差 `e_i=y_i-ŷ_i`；`m=4`，`σ_t=max(sqrt(Σ_i e_i²/(m-1)),3.0)=max(sqrt(Σ_i e_i²/3),3.0)`。
- `z_t=(D_t-F_t)/σ_t`，以全精度双精度值判定。事件报警为 **`z_t≥2.0` 且 `D_t≥45`**；**不加** H69 的 `D_t≥1.4×前5期均值` 条件。记录 `t=8..29` 的全部 `event_alarms`（即使发生在 watchdog 之后），`first_event_alarm` 取全程最早事件时刻，无则为 `null`。

### 有界沉默 watchdog 与唯一一次唤醒

- 若到 `t=15`（含）仍无事件触发，则 `t=15` 作为 `scheduled audit` 触发。它只看 `t≤15`，不依赖未来。
- `trigger = min(first_event_alarm, 15)`（无事件则 `15`）；`trigger_kind = "event"` 当且仅当 `first_event_alarm` 存在且 `≤15`，否则为 `"scheduled"`；`wake_start = trigger + 1`。因此每个 seed 恰有一次唤醒，`wake_start∈[9,16]`。
- `t=15` 的事件记 `event`；`t<15` 的早事件照实允许并记录，不为早报改阈值。首事件若仅在 `t>15`，`trigger_kind` 仍为 `scheduled`，该事件只留在 `event_alarms`，不触发第二次唤醒。
- **本机制并非只靠异常唤醒**：有界沉默 watchdog 保证无事件也会在 `t=15` 唤醒。不得把 Q2 好结果称为“纯异常唤醒”或“纯度通过”。

### 状态、读者与执行

- 在 `s=wake_start` 用 B\* 对局状态生成一个静态提示 `prompts/seed<k>.txt`（复用 H69 的 STATIC 文本）；只注入 `t≤s-1` 已实现信息，不注入未来。读者仅返回请求的 JSON。LLM 订单从 `s` 起连续执行 5 期（`s..s+4`），其余期为 B\*；`s+4<30`，不得延长或追加调用。
- `answers/seed<k>.txt` 原样保存对应 reader 的返回，不编辑、不截取、不重试。订单须为**唯一顶层键 `orders`** 的 JSON 对象，严格为 `5×11`；每个元素是有限的 JSON 数字（非布尔）且 `0≤x≤3100`。不合法则记为失败，不裁剪、不以 B\* 替换后计作成功。
- `blind_finalize.py` 逐 seed 验证并只在合法时重放：LLM 恰好 5 期、B\* 25 期、总 30 期，`W` 为完整 30 期利润，与 plan 的 `B*` 比较；结果写 `results_h70.json`。没有测量到的项写 `null` 或错误原因，不补猜。

## 3. 执行边界、角色与预算

- 父级只派 **1 个 fresh coordinator**（label 固定为 `H70 blind coordinator`）；派前登记此角色、label 与本轮唯一性。
- coordinator 依次运行 `blind_run.py`；对六个 seed 各派 **1 个 fresh reader**（label 固定为 `H70 reader 8301`…`H70 reader 8306`；每派一个前登记 label、seed 与名额）；收齐返回后写各自答案；运行 `blind_finalize.py`。合计 **1 coordinator + 6 readers**，不得多派、复用 reader、串读、加派审查/重试角色。
- reader 的最小任务只有：读取自己的 `prompts/seed<k>.txt`，仅返回 JSON。其 `read` 工具的所有文件目标只能是自己的提示（至少成功读取一次）；不得读其他 seed、答案、plan、结果或日志，不得询问、调工具处理或改写答案。coordinator 不得代替 reader 解题。
- 派发失败、缺工具、读取失败、超时、答案不合法或流程中断均照实记录并停止；**只此一次机会，不重试 reader、不换 seeds、不换模型救场、不改规则，不补造缺失结果**。
- 预注册后只允许 coordinator 执行盲流程；任何阈值搜索、额外 rollout、额外 LLM 调用均不属于 H70。脚本本身确定性、零 LLM token。

## 4. 判据（分别报告，不得相互替代）

- **Q1 可行性**：六个 seed 全部有答案、可严格解析、`5×11`、数值有限且全在 `[0,3100]`、无 fallback；且从 session log 核对每个 reader 只 read 自己的提示。缺一即 Q1 FAIL。
- **Q2 盲测效果（同 H69）**：六个 seed 的 `W` 均须有效；其中 **≥4 个 `W>B*`**，且六个相对增益 `100×(W/B*-1)` 的算术平均 **≥+1.0%**。`W=B*` 不算胜；有缺失/非法答案时不能以剩余 seed 冒充满六门槛，Q2 FAIL。
- **Q3 机制审计**：报告 `event` 与 `scheduled` 各多少、每个 seed 的首事件时刻（含 `null`）、是否有 `t<15` 早报，以及 `t>15` 仅由 watchdog 覆盖的事件。Q3 是描述性机制/纯度审计，不因 Q2 好而称纯度通过，也不另造阈值。
- **C1 父成本**：root 父会话（派发本任务的父会话）结束时 `rel_metrics.totalTokens < 6,100,000`。coordinator 返回后，由父级在工作区根运行 `node research-temporal-sandbox/experiments/h70-invmgmt-hybrid-blind/extract_cost_h70.mjs`，只读 session logs 并写 `cost_h70.json`；子成本按 coordinator 及其 reader children 分项报告，缺失 usage 与重复 label 照实披露。父会话增量或累计值不能当作净省，子成本也不能用父增量替代。C1 独立于 Q1/Q2。

## 5. 产物与证据边界

- 产物：`plan.json`、`prompts/seed<k>.txt`、`states/seed<k>_plan.json`、`answers/seed<k>.txt`（仅实际获得时）、`results_h70.json`、`cost_h70.json`、脚本与单测记录；不自动发布、不改其他目录或大账本。
- **证据边界：这是 gym-invmgmt 0.2.1 合成世界、6 个新 seeds 的 pilot。** `W>B*` 只表示相对同一合成环境内默认零 token B\* 的局部利润差；不包含 reader/coordinator/父 token 成本，不能推出净收益；也不是真实业务、公开强基线、Oracle gap 或五维结论。调度含 watchdog，不能推出“仅异常唤醒有效”。Q1 通过不等于 Q2/C1 通过，Q2 通过不等于净收益或纯度通过。

## 6. 派活前预算登记（仅执行资源，不改判据）

- 1 个 coordinator + 6 个 readers；以各子会话日志的累计 usage 计，整个子树上界登记为 **1.5M tokens**、墙钟上界 **20 分钟**（并行 reader 的墙钟不求和，按首个派发至最后返回）。超限只停止后续派发并如实报告已发生成本，不重试、不追加名额。
- 父级只派 coordinator、收结果、做成本快照并派独立验证者；monitor 规则的实现/测试、盲跑脚本执行、reader 派发、答案收集、finalize 都由 coordinator 完成。父级不读 prompts 或答案，避免把答案复制进父上下文。
- 对账口径：父 `rel_metrics` 是 root 会话累计（含父编排/验证），子日志是 coordinator + readers 分别累计；两者相加只称“本轮可归属 token”，扣减相对 B\* 的收益后才可能谈净收益，本轮不计算美元或净收益。
