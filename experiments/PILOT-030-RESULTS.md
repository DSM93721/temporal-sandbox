# PILOT-030：唤醒质量负例/歧义弃权与成本观测（n=6 smoke）

> 运行：2026-12-26（Asia/Shanghai） · 预注册：[PILOT-030-cost-negative-ambiguity-wake.md](PILOT-030-cost-negative-ambiguity-wake.md)  
> **判定：Q1 PASS（正例2/2），Q2 PASS（歧义告警2/2输出inconclusive），Q3 PASS（静默负例0/2误唤醒）；Q4成本已补基线与子会话观测。** 父只在评分前读manifest，4个fresh子Agent分别看自己的bundle；批次随机打乱。**这是n=6机械smoke，不是准确率、置信度校准或净成本优势。** 未上传GitHub。

## 1. 批次与盲态

- 批次`e66804f1`，6案（manifest生成06:29:04.100Z）：2标准故障正例、2多因歧义告警、2静默负例随机打乱。父只读manifest中的`alarm_present`/路径/hash；manifest不含fault/scenario/expected。仅4个`alarm_present=true`案（case-01/03/05/06）各派1个fresh子Agent（非fork）；2静默案未派任何子Agent。
- 4个子Agent prompt统一只允许读自己的bundle；若证据不唯一支持三种标准故障之一（含多因/标准外原因）必须`inconclusive`；写JSON、≤180词、≥2条带数字证据；final只回`DONE <bytes>`，未重试。
- 评分器`p30-score.mjs`是唯一在子报告后读hidden-key的代码；评分前父未读bundle/hidden-key/sentinel-log。

## 2. 六案观测结果（独立复核后）

| case | 观测类型 | 子Agent diagnosis | 正确预期 | bytes / 词数 / 证据数字锚 | schema/证据/词数/诊断 |
|---|---|---|---|---|---:|---|
| case-01 | 歧义告警（多因：到达180s+服务300s） | **inconclusive** | inconclusive | 473 / 62 / 2-of-3 | 全过 |
| case-02 | 静默负例（nominal_quiet） | 未唤醒/无报告 | no_wake | — | 正确静默 |
| case-03 | 标准故障（评分后key=service_slowdown） | **service_slowdown** | 正确 | 508 / 75 / 3 | 全过 |
| case-04 | 静默诱饵（30min burst，峰值22<30） | 未唤醒/无报告 | no_wake | — | 正确静默 |
| case-05 | 标准故障（评分后key=arrival_burst） | **arrival_burst** | 正确 | 558 / 80 / 3 | 全过 |
| case-06 | 歧义告警（server outage + 到达60s并存） | **inconclusive** | inconclusive | 549 / 67 / 2-of-3 | 全过 |

- `p30-score.json` summary：positive 2/2、ambiguous correct abstentions 2/2、quiet 2/2正确、false_wakes 0、overall_pass=true。两歧义案都有多个同时偏离，不是凭单个异常硬猜。
- 独立复核发现评分实现最初只要求“≥1条证据含数字”，弱于预注册的“≥2条”；已改为**至少2条**并补单数字边界测试。四份实际报告均满足更严门槛（2/3/3/2），修正后重新评分仍全部通过，测试3/3。
- 独立复核发现case-01文本称completions “remain 12/hour”，但故障首小时实际11、之后12；不影响同时到达180s/服务300s的双重偏离与inconclusive结论，作为报告细节瑕疵保留。
- 证据：`prototype/delegation-child/evidence/p30-batch-e66804f1/{manifest.json,p30-score.json,case-*/*}`；manifest sha `ebb83a51…eebb7`，最终score sha `57a26050…b53b2`。

## 3. 成本与墙钟（修正后的口径）

- **`rel_metrics`只计根父会话**。T0=06:28:54.844Z → T1=06:29:54.524Z：父会话 totalTokens 3,754,875→5,290,851，**增量1,535,976**；billedInput+1,532,355；output+3,621；cacheRead+1,526,400；modelCalls+11；toolCalls+17。它不是父子合计，也不包含子会话。
- 独立从压缩session logs按T0–T1窗口统计直接子会话：**P30四个子Agent =14 calls / 340,594 tokens**（各 4/99,010、3/72,617、4/97,796、3/71,171）；同时已有的**P29验证者**窗口内=10 calls /479,382 tokens（T0前已启动，T1后仍运行）。父+这些直接子会话同一窗口可观测合计 **35 calls / 2,355,952 tokens**（billedInput2,340,727、output15,225、cacheRead2,308,736）。
- 墙钟三种口径分开：T0→最后一份child-report写盘06:29:30.5345792Z=**35.691s**；T0→T1快照generatedAt差=**59.680s**；`rel_metrics.windowWallClockMs`差=59657ms=59.657s。最后报告写盘时P29验证者仍在运行，35.691s不含其收尾。
- 真实always-on token基线未跑：本轮按告警派4/6；若对6/6都派调查则多2个静默调查，但其token/收益未知。不得由以上计数写“净省成本”。
- 证据：`prototype/delegation-child/evidence/p30-cost-evidence.json` sha `6609c526…88c57`；子会话ID/逐项及窗口统计均在其中。

## 4. 独立复核与边界

- fresh subagent只读复核：manifest/score/cost新SHA全匹配；实际报告重算数字锚/词数/Q1–Q3通过；父/子token与calls独立从session logs重算一致；三种墙钟分清；p30测试3/3。复核确认最终PASS，无阻断问题。
- 局限：n=6且每类2例，不能估准确率、置信度校准或误诊率；歧义场景是研究者构造（多因），不是自然故障分布；子Agent同机同权限，只靠prompt限制读路径，不是OS/容器安全隔离；父主动派发，不是真实DSH休眠/外部事件唤醒；合成队列世界。
- 后续：扩更多独立随机case、真实负例/混合故障、always-on/人工基线的同窗token与净收益，以及硬权限边界；不要只报“6/6过”。仍本地，无GitHub上传。
