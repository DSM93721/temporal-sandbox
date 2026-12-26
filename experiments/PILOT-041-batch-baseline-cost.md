# PILOT-041（预注册）：大目标“省”的批处理基线——一个Agent读四个告警包是否比四个独立子Agent便宜？

> 预注册时间：2026-12-26（Asia/Shanghai），运行前冻结。用户纠正后回到大目标：P31–P39的局部指标/父子微探针不能当整体进展。P27/P30/P32已有“每告警派1个fresh子Agent”的成本，但从未测同模型用一个批处理Agent同时处理相同告警的基线。如果批量基线更便宜且同样正确，那么当前层级分解破坏“省”，必须重设计。**此为成本基线实验，不是完整五维可行性结论。**

## 1. 假设

- **H41**：在P30批次`e66804f1`的4个告警case（01/03/05/06）上，让一个fresh子Agent一次读取同样的4个bundle并返回4个诊断，若可基本正确且totalTokens < P30四个独立子Agent成本340,594的一半（**<170,297**），说明“每告警独立派fresh子Agent”的层级分解没有成本优势，至少批处理单Agent是更便宜的基线。若错误多或token不降（≥170,297），则该成本批评不成立。
- 对比口径：P30四子=14 calls/340,594 totalTokens（billed334,087/output6,507/cache312,448），来自压缩session logs。P41 batch一个子Agent的token从session log独立重算；不计根父编排（P30也不含），不是live continuously-on监控/SLO延迟对照，不能算净收益或整体五维通过。
- 仅测同样的四个告警（不纳入quiet；quiet另见P32）；同模型/同工具面，batch子Agent被允许一次读4个bundle（总约25KB），输出一次。数据是P30已评分批次，因此是基线核算/再分析，不是新样本确认。

## 2. 固定输入与判据

- 输入固定四个bundle路径（父只给路径）：
  `prototype/delegation-child/evidence/p30-batch-e66804f1/case-{01,03,05,06}/bundle.json`。一个fresh子Agent（非fork）prompt允许只读这四个bundle；不得读hidden-key/score/其它case/脚本，不派子代理。输出单JSON文件`prototype/delegation-child/evidence/p30-batch-e66804f1/p41-batch-report.json`，格式 `{"answers":[{"case":"case-01","diagnosis":...,"confidence":0..1,"evidence":[...≥2且≥2含数字],"notes"可选}, ...4项]}`；每诊断候选 arrival_burst/service_slowdown/server_outage/inconclusive；≤180词/项；final只回DONE字节。无重试/不分步。
- 评分：P30现有hidden-key与`gradeP30Report`对每个answer独立评schema/证据/词数/diagnosis正确；父评分前不读answer内容。**Q1**：4/4有效格式，且正确诊断≥3/4；**Q2**：batch子Agent totalTokens<170,297（P30四子340,594的50%）。Q1且Q2→H41 PASS（批处理成本基线成立，独立per-alarm没成本理由）；否则REFUTED（提醒如果只是格式/正确少，不能支持层级反而要重设计；如果token不低，成本批评不成立）。
- 预算：1个fresh子Agent、一轮≤5分钟；记录token/calls/首末时间、T0→报告写盘。金额不测，token不是美元；不重试、不追加样本、不改阈值。
- 若PASS，下一步要把“单批处理Agent vs 沙盘+唤醒+独立子Agent”放到同一五维门禁（真/快/省/隔/醒）并加实时流/延迟/硬隔离/真实数据；单批离线基线不能直接当always-on系统。

## 3. 产物

- 报告文件`p41-batch-report.json`；评分`p41-score.json`（代码`p41-score.mjs`）；结果`experiments/PILOT-041-RESULTS.md`；独立复核用fresh subagent重读bundle/key/report/session logs，核对4项格式/正确数/token阈值与多读输入事实；仍不上传GitHub。
