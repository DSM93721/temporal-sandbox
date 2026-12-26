# P41 独立复核包（一个批处理Agent读四个告警bundle的成本/正确性基线）

- 待核结论：P41让1个fresh子Agent一次读P30的4个告警bundle（case01/03/05/06），输出4个诊断；从session logs得 **3 calls / 92,168 totalTokens**（billed88,738/output3,430/cache75,008），为P30四独立子Agent340,594的27.06%，**Q2 token<170,297 PASS**；但4份格式全过而只 **2/4正确**（case03 service_slowdown、case05 arrival_burst正确；case01/06应inconclusive却分别猜arrival_burst/server_outage）→Q1要求≥3/4 FAIL，H41 REFUTED（批处理便宜但不足以维持P30四子4/4质量）。
- 关键解释：P30每告警独立子Agent四份全对（含两个歧义案正确abstain）；P41 batch便宜约73%但把两个歧义案硬猜成单一故障。不是“批量不省”，而是省的代价是校准/准确性损失；n=1 batch、4案小样本，不能算准确率或完整架构对照，也不能证明层级总体必要。
- 证据：`prototype/delegation-child/evidence/p30-batch-e66804f1/p41-batch-report.json` sha `8c6f68ea11cdcf8422374c906d92b59e025f54f52fa3645d8eafb9a7ae651950`；`p41-score.json` sha `8cce9e9652a6f759f767a7ba809ed1796976aeca2b600edf63a475803bc989a4`；预注册`experiments/PILOT-041-batch-baseline-cost.md`；代码`p41-score.mjs`。
- 评分口径：批处理answer含定位用`case`包装字段；p41-score先去掉该包装再用gradeP30Report，避免把包装当多余键（初版scorer误判0/4 valid，已修；报告本身没有改）。修复后valid_format4/4、correct2/4。
- 子会话session 68210484-3c87-4d57-b0b8-2d3c4fdc8b74：label Batch baseline four alarms，created 08:45:48.781Z、first 08:45:48.803Z、last 08:46:06.847Z，report mtime 08:46:03.286Z；token/calls须由session logs独立重算。
- 独立检查：两SHA/旁文件；解析报告4个answer schema/词数/证据锚；用P30 hidden keys+gradeP30Report重算correct2/valid4/Q1FAIL；session logs重算tokens/calls/首末时间并对比340,594（27.06%）与阈值170,297；确认P30旧证据/评分未改；明确限定“批处理离线基线≠always-on live系统、n4小探针、不证明净收益/层级必要”。返回逐项PASS/FAIL/INCONCLUSIVE+反例。
