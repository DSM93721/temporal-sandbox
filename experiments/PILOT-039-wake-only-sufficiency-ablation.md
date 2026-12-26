# PILOT-039（预注册）：只读≤512B告警包能否诊断？——父子深查必要性的信息充分性消融

> 预注册时间：2026-12-26（Asia/Shanghai），运行/生成前冻结。前文架构反思：如果只为时间加速，父Agent直接设计世界即可，为什么还要父→子深查？一个关键前提是受限告警包本身不足以可靠诊断，必须进一步取证。P27/P30证明full-bundle子调查能诊断，但未测“告警包是否已够”。本实验只读告警包做信息充分性消融，不解整体架构净收益。

## 1. 假设与设计

- **H39**：在当前合成三故障单服务台队列中，P1/P3/P27的≤512B `wake_report` 已携带足够区分故障的事件计数信息；一个fresh子Agent只读这个告警包（不读6KB bundle/遥测/隐藏键）仍能在多数案例正确诊断，于是“必须再派深查子Agent”的架构前提在该合成世界不成立（应简化/批评冗余）。反向则说明需更深证据，支持分层取证的必要性（但不证明净收益）。
- 新批6个challenge：`arrival_burst`、`service_slowdown`、`server_outage`各2个、顺序随机、新challenge id。每案`buildChallengeArtifacts`用既有确定性队列世界生成bundle与key；另存**compact wake_report**为`wake-only.json`，字节数≤512（实际记录于manifest）。父只读manifest（不含故障/scenario）；生成器不打印标签。各案写bundle/key留档，但子Agent不得读取。
- 6个fresh子Agent（不用fork），各prompt仅给`wake-only.json`绝对路径与候选三故障/`inconclusive`；不得读其它文件/隐藏键/其它case/脚本，不派子代理。要求严格JSON：diagnosis、confidence、evidence≥2字符串且≥2条含数字、可选notes；≤180词；写`wake-only-report.json`，final只回`DONE <bytes>`。无重试、不追加案例。
- 这是单阶段诊断消融，不是完整父子层级对照；父只收报告最终字节，评分后才知道标签。

## 2. 判据与预算

- **Q1格式/证据**：6份报告中至少**5/6**满足schema/≤180词/≥2条数值锚（`gradeP30Report`）；缺失/报告非法按失败。
- **Q2诊断**：至少**5/6**报告schema有效且diagnosis等于隐藏fault；`inconclusive`或错答不算正确。若Q1且Q2同时成立→H39 PASS（“≤512B告警包基本充分，深查非必须”）；否则H39 REFUTED（“告警包通常不足，需要进一步调查”）。
- n=6是机械消融，不估准确率/校准/其他世界/真实数据。错误与弃权都保留；不得事后换案例/换模型/放宽 scorer。
- 预算：一轮生成+6个fresh子Agent+评分，总墙钟目标≤10分钟；记录每子会话calls/totalTokens/首末时间（从session logs）并与P30四full-bundle子340,594 tokens作背景比较，不是同案配对。父`rel_metrics`只作背景且注明了混入。无always-on/人工/净收益结论。
- 若H39 PASS：当前合成世界的告警包可能过富/泄漏故障指纹，是威胁有效性的设计缺陷；后续需控制告警包信息量（如删去事件计数）再谈需要深查/隔离，不应把冗余层级当必要。若REFUTED：量化多少案例仅从wake无法判，需补齐哪类遥测与下一步分层vs平铺对照。

## 3. 产物

- 代码`prototype/delegation-child/{p39-generate.mjs,p39-score.mjs}`；批次`evidence/p39-batch-<id>/{manifest.json,case-*/wake-only.json,wake-only-report.json,...}`；结果`experiments/PILOT-039-RESULTS.md`。
- fresh subagent独立复核：SHA/字节≤512、wake-only内容不含故障标签/未泄漏bundle、6报告schema/证据/词数/正确性、token/session logs、Q1/Q2；不得沿用主代理结论。仍不上传GitHub。
