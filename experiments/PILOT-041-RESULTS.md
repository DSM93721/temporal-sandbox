# PILOT-041：大目标“省”的批处理基线——一个Agent读四个告警包

> 运行：2026-12-26（Asia/Shanghai） · 预注册：[PILOT-041-batch-baseline-cost.md](PILOT-041-batch-baseline-cost.md)  
> **判定：H41 REFUTED（Q1 FAIL、Q2 PASS）。** 一个fresh批处理子Agent一次读P30四个告警bundle：**3 calls / 92,168 totalTokens**（billed88,738、output3,430、cache75,008），是P30四个独立子Agent340,594的 **27.06%**（省72.94%，通过token<170,297门槛）；4份格式合法，但**只2/4诊断正确**：case03 service_slowdown、case05 arrival_burst正确，两个歧义案case01/06被高置信硬判为arrival_burst/server_outage（应inconclusive）。**批处理更便宜，却未保住P30独立子Agent的4/4质量；不能据此说省是免费，也不能证明层级必要。** 独立复核逐项一致。未上传GitHub。

## 1. 固定做法与口径

- 输入：P30批次`e66804f1`四个告警bundle case01/03/05/06（与P30四个独立子Agent相同4案）；P41只派**一个**fresh子Agent（非fork）一次读这4个bundle，写`p41-batch-report.json`（4个answer）；不读hidden-key/旧报告/脚本，不重试。
- 预注册Q1：4/4格式合法且≥3/4诊断正确（按P30 hidden-key，`inconclusive`必须用于两个歧义案）；Q2：session totalTokens<170,297（P30四子340,594的50%）。Q1且Q2→PASS；否则REFUTED。
- 评分：`p41-score.mjs`读取批处理report，每answer去掉仅用于定位的包装`case`字段后用`gradeP30Report`评schema/证据/词数/正确性。初版未剥`case`导致4项`no_extra_keys=false`假失败，已修为先剥包装；报告文件未改，复审确认是纯scorer包装效应。

## 2. 结果

| case | 预期（P30 hidden key） | 批处理诊断 | 词数 / 证据 / 数字锚 | 正确 |
|---|---|---|---|---:|
| case-01 | inconclusive（mixed_moderate） | **arrival_burst**（高置信.99） | 42 /2 /2 | ✗ |
| case-03 | service_slowdown | **service_slowdown** | 48/2/2 | ✓ |
| case-05 | arrival_burst | **arrival_burst** | 38/2/2 | ✓ |
| case-06 | inconclusive（mixed_outage_burst） | **server_outage**（高置信.99） | 40/2/2 | ✗ |

- valid_format **4/4**、correct **2/4** → Q1 **FAIL**。批处理session：**3 calls/92,168 totalTokens**（input13,730、output3,430、cacheRead75,008、billed88,738；3次带usage回复，另有5次工具调用：4 read+1 pwsh）→ Q2 **PASS**（92,168<170,297）。
- P30对照：四个独立子Agent **14 calls/340,594 tokens**，四案全对（包括两个歧义案正确弃权）。P41 batch量仅为27.06%，省约73%，但歧义处理退步；这是清楚的**成本—质量权衡**，而不是“批量总是更好/层级必要”的单向证明。
- 证据：`prototype/delegation-child/evidence/p30-batch-e66804f1/p41-batch-report.json` sha `8c6f68ea11cdcf8422374c906d92b59e025f54f52fa3645d8eafb9a7ae651950`；`p41-score.json` sha `8cce9e9652a6f759f767a7ba809ed1796976aeca2b600edf63a475803bc989a4`。

## 3. 独立复核

- fresh subagent：两SHA/旁文件匹配；报告顶层4个case不重复，去包装后4/4格式、词42/48/38/40、各2证据/2数字锚；correct2/4（case01/06错）；p41-score深比较一致；压缩日志确认该子会话fresh、直接、created08:45:48.781Z、first48.803Z、last08:46:06.847Z、report mtime08:46:03.286Z、3calls/92,168tokens等；P30四子14/340,594重算一致，比例27.06%、降幅72.94%；P30旧score/四report未改；包装bug修复前后0/4→4/4印证纯scorer效应。同意H41 REFUTED（Q1 FAIL/Q2 PASS）。

## 4. 大目标反馈

- **省**：若每次告警各起一个fresh子Agent，P30四案花340,594 tokens；一个batch子Agent同四案只花92,168（27%）。说明当前“每告警独立调查者”成本可能很高，不能拿它当低成本默认；但batch在歧义案硬猜，不能因为便宜就升级为通过。
- 当前结果只证明一个**离线批处理基线**更便宜但质量较差：n=1 batch、4告警小样本、复用P30已评数据；不含父编排/实时流/延迟/美元/硬隔离/净收益。下一步五维门禁应把“正确率/校准×总成本×延迟×父上下文/隔离”一起比，而不是只报72.94%节省；若不能在同质量下省，则“省”门禁FAIL。
- 真实数据保真、OS硬隔离、真实DSH休眠/外部唤醒、父子预算闸仍未实现；P41没有改变这些总体缺口。未上传GitHub。
