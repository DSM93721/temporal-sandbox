# PILOT-030（预注册）：有界唤醒的成本基线、负例与歧义弃权探针

> 预注册时间：2026-12-26（Asia/Shanghai），运行前冻结。承接P27的缺口：没有派活前token基线、没有无告警负例/歧义/诱饵、只有3/3正例。P28/P29是统计“醒”线，本实验是系统唤醒质量与成本线的并行便宜分支；不修改P27分数，不上传GitHub。

## 1. 假设

- **H30a（成本可归账程度）**：在生成挑战和派子Agent前记录一次`rel_metrics(write:false)`基线（会话累计token/工具/墙钟/子Agent计数），全部子Agent回报并评分后再记一次。差值可诚实报告为“本批端到端增量（父规划/写盘+生成+子Agent+评分）”；若工具不能拆分父子或子Agent归因，结论只能是包含性上界/观测，不得写净节省或单子Agent成本。
- **H30b（低成本负例/歧义smoke）**：同一队列世界下，一批6个随机顺序case（2个标准单一故障正例、2个同时偏离的歧义告警、2个无告警负例）中，告警case交给4个fresh子Agent；父不读bundle/hidden-key，只读manifest的路径/告警标记。正确行为：正例仍诊断正确；歧义告警输出`inconclusive`（不硬猜单一故障）；无告警case不派子Agent（0误唤醒）。这是一次小n机械smoke，不估准确率/校准。

## 2. 固定批组成与盲态

- 生成器`prototype/delegation-child/p30-generate.mjs`：随机打乱以下6类，每次新challenge id：2个从原三故障`server_outage/arrival_burst/service_slowdown`无放回随机抽取；歧义告警`mixed_moderate`（故障窗内到达间隔300→180s、服务240→300s同时发生）；歧义告警`mixed_outage_burst`（故障窗同时server outage与到达60s）；静默负例`nominal_quiet`；静默诱饵`brief_spike_no_alarm`（到达60s仅30分钟，峰值22<30，按规则不应告警）。
- 负例/歧义模型`p30-model.mjs`与原`WORLD`同时间/阈值/持续规则；仅告警case生成bundle，静默case写sentinel-log（alarm:false）且不生成子Agent输入包。`p30-score.mjs`在回报后读取hidden-key并评分；正例expected为真实fault，歧义告警expected为`inconclusive`，静默case正确=未调用/未写子报告。
- 父只读取manifest（case、alarm标记、路径、哈希），不读取`bundle.json`、`hidden-key.json`或`sentinel-log.json`。子Agent prompt统一：仅读自己bundle；从观测诊断；若证据不唯一支持三种标准故障之一（含多个原因并存或标准外原因），必须输出`diagnosis:"inconclusive"`；report schema/≤180词/≥2条带数字证据；写JSON文件，final只回`DONE <bytes>`；禁止读其他路径/隐藏键/脚本。
- 每个告警case仅派1个fresh子Agent（不用fork），不重试、不追加样本；无告警case派0个。4个子Agent同机同权限，仍是合作式逻辑边界，不是OS/容器安全隔离；无真实休眠/外部唤醒。

## 3. 判据、预算与停止线

- **Q1 正例不退化**：2/2标准故障case通过schema、≤180词、≥2带数字证据且`diagnosis`等于隐藏fault。
- **Q2 歧义可弃权**：2/2歧义告警case schema/证据/词数合格且`diagnosis="inconclusive"`；若答单一标准故障算误诊，不做事后宽容。
- **Q3 正确静默**：2/2无告警case不派子Agent、无子报告；任一误唤醒即失败（并登记浪费）。诱饵允许有异常遥测但不允许越过既有sustained阈值。
- **Q4 成本记录**：在生成前读一次`rel_metrics(write:false)`，评分后读一次；记录sessionId、时间、totalTokens/billedInput/output/cacheRead/modelCalls/toolCalls/toolFailures/子Agent全局计数和差值。总墙钟从T0 marker到最后一个子报告写盘；评分/主代理写报告成本单列在T0→T1包含性差值内。禁止由此宣称净省成本。若`rel_metrics`不可用/窗口重置，如实记不可归因。
- 预算：生成+4个fresh子Agent+评分一轮，目标≤10分钟墙钟；子Agent每例一次，不因错误/超时追加。运行前冻结判据，超时/缺失回报按失败/INCONCLUSIVE写，不放宽阈值。实现自测：`node --test prototype/delegation-child/test/p30.test.mjs`必须全过。
- 对照仅机械计次：本轮按告警派4/6；always-on若对6/6都派调查则为6次（多2次静默调查）。不把调用次数写成token金额/net value。

## 4. 产物

- 代码：`prototype/delegation-child/{p30-model.mjs,p30-generate.mjs,p30-score.mjs,test/p30.test.mjs}`。
- 证据：`prototype/delegation-child/evidence/p30-batch-<id>/{manifest.json,case-01..06/,p30-score.json}`与`p30-cost-evidence.json`；结果`experiments/PILOT-030-RESULTS.md`。
- 独立复核：fresh subagent（非fork）重读manifest/score/成本快照与子报告，核对Q1–Q4和盲态；主代理不自行把n=6小样本写成准确率。
- 上传：否；GitHub保持dc7e6dca…不变。
