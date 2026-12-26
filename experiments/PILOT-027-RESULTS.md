# PILOT-027：端到端有界唤醒闭环——随机三例结果

> 运行：2026-12-26（Asia/Shanghai） · 预注册：[PILOT-027-integrated-bounded-wake-cycle.md](PILOT-027-integrated-bounded-wake-cycle.md)  
> **判定：Q1 PASS（三个全新随机隐藏故障挑战，事件驱动世界告警包348/346/346B≤512B、bundle与key哈希匹配）；Q2 PASS（3/3报告schema合法、词数92/53/102≤180、各3条数值锚证据）；Q3 PASS（3/3诊断正确，独立scorer `overall_pass=true`）；Q4记录：从start marker到最后一个报告落盘墙钟16.737s；同机同权限、真实休眠/净成本未测；未上传GitHub。**
> **系统级意义：队列世界→有界告警→父盲派fresh子Agent→受限bundle调查→独立评分，这条组件链第一次作为同一个端到端smoke闭合，且随机三例恰覆盖三种故障。不是Temporal Sandbox整体可行或净省成本的证明。**

## 1. 做法与盲态

在新预注册后调用既有`make-challenge.mjs`三次，每次新随机challenge id和新hidden-key；生成器**没有打印fault**。父只保存路径/哈希，没有读取任何`bundle.json`/`hidden-key.json`内容；没有把答案给子Agent。三份bundle/隐藏键在子Agent写报告后核验哈希与生成时一致。

- 注入角色：3个全新 `subagent`（非fork），各只拿自己的bundle路径、三种候选故障及输出规范；明确禁止读其它文件/隐藏键。每个把JSON写到自己的`child-report.json`，最终只回`DONE <bytes>`；父在评分前没有看报告/诊断内容。
- 独立评分：三份报告全部落盘后才调用既有`score.mjs`，它是唯一读取hidden-key与report的代码，输出`score.json`。
- 预算是3个调查子Agent、一次评分；未因错误重试或追加样本。子Agent同机同权限，路径/题面审计是逻辑边界，不是OS/容器安全隔离。

## 2. 三例结果

| challenge | 隐藏故障（评分后得知） | bundle bytes | wake_report bytes | 报告 bytes | 词数 | evidence条数 | confidence | schema/证据/诊断 |
|---|---|---:|---:|---:|---:|---:|---:|---|
| `dcd9f5c8184da9a3` | **arrival_burst** | 6381 | **348** | 603 | 92 | 3 | .99 | 合法 / 有数值锚 / **正确** |
| `c97bcf9c55bf4563` | **service_slowdown** | 6337 | **346** | 393 | 53 | 3 | .99 | 合法 / 有数值锚 / **正确** |
| `7c08091079481172` | **server_outage** | 6416 | **346** | 729 | 102 | 3 | .99 | 合法 / 有数值锚 / **正确** |

- 三个随机挑战恰好各出现一种故障；三次 `gradeReport` 均 `schema_valid=true, required_keys_present=true, no_extra_keys=true, confidence_valid=true, evidence_ok=true, numeric_anchor_present=true, diagnosis_correct=true, overall_pass=true`。结果3/3。
- 三个`wake_report`均≤512B；bundle尺寸约6.3KB（有限内景包，非完整30日原始事件流）。`bundle_sha256`与`key_sha256`均与生成器stdout一致；三者challenge id不同且不是旧P3的`fb3a...`。
- **复核更正：** 独立复核者按`boundary.mjs`的`Buffer.byteLength(JSON.stringify(report),'utf8')`重测为 **348/346/346B**。初稿的358/356/356是 PowerShell `ConvertTo-Json -Compress` 把报告里的`>`转义成`\u003e`（每处+5B、两处+10B）后的重序列化长度，不是实际预算/存盘JSON字节数；已全稿修正，≤512B实质结论不变。
- 从start marker到最后一个子Agent报告落盘墙钟 **16.737s**（包含生成、3个并行fresh子Agent的模型/工具执行与写盘；非受控性能实验）。子Agent最终只回`DONE 603/393/729`，父在评分前未获得诊断内容。

产物位于各自新目录：
- `prototype/delegation-child/evidence/challenge-dcd9f5c8184da9a3/{bundle.json,hidden-key.json,child-report.json,score.json}`
- `prototype/delegation-child/evidence/challenge-c97bcf9c55bf4563/...`
- `prototype/delegation-child/evidence/challenge-7c08091079481172/...`

## 3. 这推进了什么、没推进什么

**推进（系统层smoke）：** 之前P1的世界/告警、P3的单次子Agent、P2–P26的统计哨兵分开验证。本轮真实调用3个fresh子Agent，在三个新随机挑战上把**世界→受限bundle→调查→有界结构化回报→独立评分**串起来，3/3正确，且父在评分前未读原始包/隐藏键。这是向大目标中“醒得对、隔得开、父收有界反馈”迈出的一步。

**仍没有证明：**
- **没有真实“模型退场/休眠→系统自动唤醒”**：本轮由父主动生成并派发子Agent，不是DSH会话实际休眠/外部事件唤醒；运行时本身仍是本地Node，不涉及LLM continuation。
- **没有净成本优势**：未记录本轮完整父子token基线（工具只给全局累计，无法隔离归因），16.7s墙钟不等于便宜；三个子Agent、父规划与写入本身可能很贵。无always-on/人工基线比较。
- **没有安全隔离**：同机同权限、无容器/OS账户；只能按可见题面/工具输出说明未读取越界，不能证明恶意子Agent无法绕过。父读bundle的“未读”由工具记录保证，子Agent实际只读哪些文件没有硬审计。
- **不是可靠准确率**：n=3且每类一次、故障模式区分明显，3/3只说明机械闭环可用，不能估错误率或置信度校准（.99是子Agent自报，未验证）。
- **保真/真实性**：队列世界是合成的；无真实数据、无持续外部事件验证。

## 4. 下一步与同步状态

- 要让“成熟”更实在：先补**父/子token和工具成本账**，再用更多独立随机挑战（含诱饵/歧义/无故障负例）评准确率/误唤醒，至少证明简单always-on基线下的净收益或成本不优；安全隔离仍需OS/容器级权限而非题面。
- 也可回到统计线做模型选择/BIC以修复4→3失配，但那仍是“醒”的子问题。系统层建议优先做成本/负例与真实退场，不再把3/3当总体结论。
- **未上传GitHub，GitHub仍停在P20提交；P21–P27及本轮新挑战只本地。** 等用户允许后再统一同步（需要把新文件加入发布清单）。

## 5. 复现注意

三例为随机新挑战，不可用固定种子逐字重放；证据目录保留bundle/key/report/score与哈希。生成器/评分器来自`prototype/delegation-child`（P3既有代码，未改评分口径）。本轮的父盲态由会话工具记录支持，非形式化泄漏证明。
