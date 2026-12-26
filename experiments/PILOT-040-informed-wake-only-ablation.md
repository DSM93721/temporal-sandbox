# PILOT-040（预注册）：补齐世界模型后，告警包本身能否直接诊断？——P39的配对随访

> 预注册时间：2026-12-26（Asia/Shanghai），运行前冻结。P39把≤512B wake-only给未告知世界模型的fresh agent，6/6全部inconclusive但格式过；独立复核指出wake计数按三类完美分组（信息可分但不自解释），manifest hash也可枚举。本轮只做配对随访：在**同一P39六案wake-only**上给fresh agent补齐名义世界与故障机制，看是否需更深bundle。不是新样本确认，不能外推。

## 1. 假设

- **H40**：P39的0/6主要因为fresh agent缺少父/模拟器拥有的世界模型，而非告警包信息不足。给同一6个wake-only补充**名义世界与故障机制**（不给显式映射表、不给bundle/遥测/key）后，fresh子Agent可在**≥5/6**案正确诊断。若是，则支持（在这些确定性合成案中）知道世界模型的父可直接映射wake，不必派深查子Agent；仍不能证明普遍层级/净收益。
- 若<5正确，则即便有世界模型，仅告警包仍不充分，需要进一步证据；不能事后加更多提示/映射救场。

## 2. 固定输入与新增上下文

- 复用P39 batch`504896c1`同一6个`wake-only.json`（348/346/346/346/346/348B），隐藏标签保持；不重生成/不换案例。P39原6份wake-only-report保持不变；本轮报告写各case `informed-report.json`。
- 6个fresh子Agent（不用fork）仅读自己`wake-only.json`，不得读bundle/key/其它case/旧报告/manifest/脚本；不派子代理。Prompt在P39基础上加入以下**角色拥有的世界模型**（父/构造者本来拥有；不给显式事件计数映射表）：
  1. 单服务台FIFO队列，名义到达间隔300模拟秒，名义服务时间240秒，horizon=30模拟日；
  2. 故障从第5日初开始持续48h；
  3. `arrival_burst`：故障窗内到达间隔变为60秒；
  4. `service_slowdown`：故障窗内服务时间变为480秒；
  5. `server_outage`：故障窗内服务器不可用、不完成服务（并会产生server_down/server_up事件）；
  6. sentinel规则：队列≥30持续≥600模拟秒触发；wake_report含整个horizon的events/arrivals/completions总计数、告警时queue/threshold/sustained等；
  7. 诊断候选仍四类`arrival_burst`/`service_slowdown`/`server_outage`/`inconclusive`；只在模型+报告支持唯一故障时诊断，否则inconclusive；报告schema/≤180词/≥2条数值锚同P39；final只回DONE字节。
- 这属于“给父已有模型”而不是给额外原始遥测；没有告诉Agent三类各自的queue/events精确数字，它需自行由世界规则推理。

## 3. 判据与预算

- **Q1格式**：6份informed-report至少5/6 schema/≤180词/≥2数字锚；缺失/非法失败。
- **Q2诊断**：至少5/6报告schema有效且diagnosis=隐藏fault；inconclusive/错答不算。Q1&Q2都达→H40 PASS；否则REFUTED。
- 配对比较：同案P39未告知0/6全inconclusive、格式6/6；P40知模型看是否≥5/6正确。因P39数据/标签已看过后再设计同案随访，只作行为干预证据，不是fresh-sample确认；不能把n=6当准确率/校准。
- 预算：6个fresh子Agent一轮，总墙钟目标≤10分钟，不重试/不追加；记录每子session logs calls/tokens/首末时间、T0→最后报告时间，与P39六子510,320 tokens/23calls作背景比较。父rel_metrics只背景且注明口径。无净省/真实数据/硬隔离声明。
- 若PASS：下一步必须做“删去events/arrivals/completions等泄漏计数，仅留queue/threshold/sustained±世界模型”的wake-only消融，确认父直接判断是否仍成立；再做父直接/单Agent事件唤醒/父子深查同预算对照。

## 4. 产物

- 6报告`evidence/p39-batch-504896c1/case-*/informed-report.json`；评分`p40-score.json`（代码`p40-score.mjs`，复用`gradeP30Report`）；结果`experiments/PILOT-040-RESULTS.md`；独立复核用fresh subagent重读原wake、报告、key、manifest、session logs重算Q1/Q2/正确数/成本并找反例。不上传GitHub。
