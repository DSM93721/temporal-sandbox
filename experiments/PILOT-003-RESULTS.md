# PILOT-003：有界包 → 全新子 Agent 调查结果

> 运行：2026-12-26（Asia/Shanghai） · 预注册：[PILOT-003-child-investigation.md](PILOT-003-child-investigation.md)  
> **判定：D1–D4 全过，本轮单次逻辑委派 smoke SUPPORTED（仅一次）。** 不是安全隔离，不是多例准确率，也不是成本优势证据。

## 1. 结论

随机隐藏挑战 `fb3a88150c4ad479` 中，一个全新 `subagent` 只被给了内景包路径与有限题面，返回了一个 48 words 的 JSON：诊断 `arrival_burst`，置信度 `0.98`，两条带数字/时刻的证据。独立评分器读取此前未向父展示的隐藏键后确认：**expected = arrival_burst，submitted = arrival_burst，overall_pass = true**。

| 判据 | 结果 | 证据 |
|---|---|---|
| **D1 逻辑边界按约执行** | **PASS（程序性）** | 生成器只打印 challenge id、路径、SHA256，不打印故障；父的工具交互没有读取 `bundle.json` 或 `hidden-key.json`；只 spawn 1 个 fresh `subagent`，未 fork、未重试；`rel_metrics` global `subagentStarts=1, subagentEnds=1`。限制：子 Agent 的确切工具调用次数无法从父会话独立遥测，见下文 |
| **D2 有界结构化回报** | **PASS** | `score.json`：`schema_valid=true`，required/no extra keys=true，confidence 合法，`evidence_count=2`，`word_count=48 ≤180`，`numeric_anchor_present=true` |
| **D3 单次诊断正确** | **PASS** | `submitted_diagnosis=arrival_burst`；`expected=arrival_burst`；`diagnosis_correct=true` |
| **D4 证据锚定（最低机械检查）** | **PASS** | 两条非空证据均含具体数字/时间，至少一条含数字；评分器 `evidence_ok=true`。未把机械含数字检查写成语义充分核验 |

## 2. 子 Agent 回传（父收到的唯一反馈）

```json
{"diagnosis":"arrival_burst","confidence":0.98,"evidence":["At hour 432000 arrivals jump from 12/hour to 60/hour; sample arrivals occur every 60s (432000, 432060), versus the nominal 300s interval.","Completions continue at 15/hour through the burst, with sample completions 240s apart (432240, 432480), matching nominal service time."],"notes":"Continued nominal-pace completions argue against both an outage and slower service."}
```

- 子 Agent 是 `subagent`（fresh，非 fork），题面只含角色、授权路径、三故障定义、预算与输出 schema；没有把父对话、预注册猜测或隐藏键给它。
- 隐藏键由独立脚本随机生成并由 `score.mjs` 读取；父只在评分后的 `score.json` 中看到 expected。 
- **边界诚实说明：** 当前子 Agent 默认仍运行在同机同用户权限下，不能从技术上阻止恶意子 Agent 搜索答案键；我们只能从题面限定与父侧工具记录说明“按约执行”。子 Agent 的自报 48 words 能由评分器复核；它是否严格只做了 1 次 `read`，父会话未暴露内部工具 trace，因此不能写成硬验证。父这一侧的“不读原始包/键”是按可见工具记录确认的。

## 3. 产物与哈希

公开证据目录：`prototype/delegation-child/evidence/challenge-fb3a88150c4ad479/`

| 文件 | 字节 | SHA256 |
|---|---:|---|
| `bundle.json` | 6381 | `3a7cbeb74cf8f6b338ade3a0080cb5a61f38642c96660153ddc937c1e89fb8c9` |
| `child-report.json` | 432 | `286d2e34f7a17f13b2a539656b7184f034ddf629b2d100b084feefd25acf2969` |
| `score.json` | 453 | `a8e447f334331d795b5d741e8d9a4661d68c31915e998a52f16984a5967763ef` |

`hidden-key.json` 的 SHA256 为 `89efd95a8c7b4ab9db32e7106be696d9f5e97ef5eb012e50fb50d6c2aa2e7778`，与生成器打印的哈希一致；其答案已通过评分结果公开，隐藏键文件不随公开包发布。`bundle.json` 不含三种故障标签字符串，且由 `make-challenge.mjs` 对三故障输出均通过自测。 
自动测试：`node --test .../test/delegation.test.mjs` **5/5 通过**（三故障告警/26 小时遥测、可区分模式、包不泄漏标签、评分器好例/坏例）。

## 4. 这次说明了什么、没说明什么

**说明了一个机械闭环可以这样跑通：** 父不必读沙盘原始遥测，只把受限内景包交给独立子 Agent，子能归纳出故障并用带数字/时间的短证据回传，评分器能独立核对隐藏答案与格式。与“父自己看完整日志”相比，这至少演示了**角色分工与有界反馈是工程上可实现的**，而且只派了一个很小的子调用，没有让子 Agent 接触父的猜测。

**不能说明：**
- 不能说明安全隔离：同机同权限、无 OS 账户/容器/只读挂载，prompt 约束可被恶意行为绕过。
- 不能说明准确率或置信度校准：只有 1 次、3 选 1 且故障模式差异明显；0.98 的置信度未经验证，不能当统计可靠性。
- 不能说明父决策未受泄漏：父设计了候选故障也知道分布，只是不知道这次随机键；真正的父盲测（父仅凭报告采取行动）未做。
- 不能说明孙 Agent、证据回执签名、防篡改、事件多样性与真实世界沙盘保真。
- 不能说明净成本低：见下。

## 5. 成本自查再次更新

- `rel_metrics` 在 2026-12-26T02:49:36Z（4 turns）累计 **28,522,776 token**；billedInput 28,338,041，output 184,735，cacheRead 28,202,752（占 99.5226%）。
- 与上一个快照（20,176,435）差 **8,346,341 total tokens**、`34,575 output`、`8,302,208 cacheRead`，总量为上一快照的 `1.4137×`（差值含父规划/写码/测试/推理/派活；`rel_metrics` 不可独立分离 child token，因此不把这 8.35M 全归给子 Agent）。
- 子最终只回 48 words、2 条证据，**回报很短不等于整轮便宜**。一次 fresh child 也没有让项目达成“低成本少量算力”的目标。账本更新于 [COST-LEDGER.md](../COST-LEDGER.md)。

## 6. 最便宜的下一步建议

1. **先加固边界而不是先加更多 Agent：** 给调查子 Agent 一个真正的只读/去权视图（独立进程/账户或至少独立只读目录与审计），再重复同一类单次调查；否则“逻辑角色边界”不能升级为“安全隔离”（TS-41）。
2. **小批量稳定性：** 如需准确率，预先冻结 n 个小挑战（含诱饵/歧义），而不是看一次对错后继续抽到满意；也要报告每次父/子 token。当前一次正确不应被写成“子 Agent 可靠”。
3. **或做 TS-36：** 让一个孙 Agent 专门复核证据，子 Agent 汇总后给父。但这会增加调用和 token，先有预算闸再跑；本轮到孙 Agent 为止不做。
