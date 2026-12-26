# PILOT-042（预注册）：同质量的更便宜批处理是否可能？——带多因检查清单的cautious batch

> 预注册时间：2026-12-26（Asia/Shanghai），新批生成/运行前冻结。五维门禁的“省”缺口：P41单个batch把P30四告警成本从340,594降到92,168（27.06%），却只2/4正确，两歧义案被高置信硬猜，而P30四独立子4/4正确。P42问：若给batch Agent明确分步清单（逐案检查到达异常、服务异常、健康事件，超过一种机制或非标准机制则inconclusive），它能否在新告警批上同时做到**4/4正确且<170,297 tokens**？这是同质量成本基线，不是整体五维/净收益。

## 1. 固定设计

- 新生成一批P30式6案（`p30-generate.mjs`：2标准正例+2多因歧义告警+2无告警静默，随机故障/顺序，新challenge id）。父只读manifest的`alarm_present`与路径，不读bundle/key/score，不事先知道哪些是歧义/静默；**只取4个alarm_present=true案**给 batch Agent（静默不进batch，与P41只读4告警一致）。每案仍有bundle/key，隐藏键评分后读取。
- 一个fresh子Agent（非fork）仅读这4个bundle，不读hidden-key/旧报告/脚本、不派子代理。prompt统一要求：
  1. 对每个case分别记录 observable：arrivals是否偏离名义300s/12每小时、completions/服务间隔是否偏离240s、health_events是否有server_down/up；
  2. 若只出现单一标准机制且无其它机制→对应该故障；若同时出现≥2机制（如到达增多+服务变慢、或到达增多+server outage）或只有标准外异常/不足证据→必须`inconclusive`；
  3. 不得因某个信号最强就忽略第二个机制；每案证据≥2条且至少2条含数字；≤180词/案。
- 输出单JSON`p42-batch-report.json`，`{"answers":[{case,diagnosis,confidence,evidence,notes?},...4项]}`；最终reply只DONE bytes；无重试、不追加。
- 不把P41已看数据调成成功；本P42必须新生成批。若新批只有不足4告警（设计保证2标准+2歧义共4）则报告并停止，不补抽。
- 五维门禁背景：P41 batch92,168 tokens/2correct；P30四子340,594/4correct。Q2阈值沿用**170,297**（340,594的50%），因为要以P30同质量为成本参照；新批token不保证同分布，只作探针。

## 2. 判据/预算

- **Q1质量同P30**：4/4报告格式合法（schema、≤180词、≥2数值锚）且**4/4诊断正确**（2个多因案必须inconclusive）。这是“同质量”要求；3/4或2/4不算。
- **Q2成本**：batch子Agent session totalTokens<170,297（P30四独立子340,594的50%），以压缩session logs及子会话label独立重算；父编排不计（两臂都不计）。
- Q1且Q2→H42 PASS：谨慎批处理在新批保持P30四子质量且成本<半，说明“省”不必靠降低质量，可直接入五维门禁同质量基线；否则REFUTED（仍不能证明层级必要，只说明该batch清单不够/成本不低）。
- 预算：1个fresh子Agent，一轮≤5分钟，不重试、不改清单/追加样本。n=4小探针，不估准确率/校准，不证明总体净收益/硬隔离/真实数据。

## 3. 产物

- 新批目录`prototype/delegation-child/evidence/p30-batch-<id>/`，其中`p42-batch-report.json`、`p42-score.json`；代码`p42-run-meta.json`记录4告警路径/T0；评分`p42-score.mjs`从新manifest取hidden keys、去包装case后用`gradeP30Report`；结果`experiments/PILOT-042-RESULTS.md`。
- fresh subagent独立复核SHA/新批生成时间/4告警范围/4份格式与正确性/tokens<170,297/旧件未改/限定；未复核不写已验证。仍不上传GitHub。
