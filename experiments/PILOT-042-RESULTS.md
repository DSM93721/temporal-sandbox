# PILOT-042：带多因检查清单的谨慎批处理——同质量成本基线

> 运行：2026-12-26（Asia/Shanghai） · 预注册：[PILOT-042-cautious-batch-quality.md](PILOT-042-cautious-batch-quality.md)  
> **判定：Q1 同质量 PASS；Q2成本门槛 FAIL；H42 REFUTED。** 新批`ad2cd334`四个告警（02/03/05/06）由一个fresh批处理Agent按多因检查清单一次读完：**4/4格式有效、4/4正确**（02 server_outage、03 inconclusive、05 arrival_burst、06 inconclusive），达到P30四独立子Agent的4/4质量；session成本 **185,500 tokens**，为P30四子340,594的 **54.46%**，少花 **45.54%**，但未达预注册的<170,297（差15,203）→Q2 FAIL。**批处理加检查清单能同质量且更省，预注册的“50%档”没达到；不能把45.54%写成总体净收益或证明层级必要。** 独立复核通过。未上传GitHub。

## 1. 设计与输入

- 用`p30-generate.mjs`新生成P30式6案批`ad2cd334`（2标准+2歧义+2静默，随机顺序；父只读manifest alarm标记）。4个告警为case02/03/05/06（静默case01/04不纳入，与P41口径一致）。
- 一个fresh子Agent（非fork）只读4个bundle（日志审计：read×4仅各bundle，write×1报告，pwsh×2查大小/读报告校验，sop×1 math×4；无key/旧报告/脚本/manifest其它case路径、无子代理）。prompt要求逐案检查到达/服务/health三类观测；只有单一标准机制才下诊断，出现≥2机制或标准外/证据不足必须inconclusive。
- 输出`p42-batch-report.json`（4 answers）；评分`p42-score.mjs`按新manifest hidden keys去包装case后调用`gradeP30Report`；父评分前没读key/报告内容。

## 2. 结果

| case | 隐藏故障（评分后） | submitted diagnosis | 词数 / 证据 / 数字锚 | 正确 |
|---|---|---|---:|---:|
| case-02 | server_outage | **server_outage** | 58 /3 /3 | ✓ |
| case-03 | inconclusive（mixed_outage_burst） | **inconclusive** | 60 /3 /2 | ✓ |
| case-05 | arrival_burst | **arrival_burst** | 67 /3 /3 | ✓ |
| case-06 | inconclusive（mixed_moderate） | **inconclusive** | 66 /3 /2 | ✓ |

- Q1：valid_format **4/4**，correct **4/4** → 同P30质量，PASS。Q2：batch session **6 calls / 185,500 totalTokens**（input14,379、output3,697、cacheRead167,424、billed181,803），P30四子340,594的**54.46%**、省**45.54%**，比170,297门槛高15,203 → **FAIL**。因此H42按预注册REFUTED。
- 子会话`18ec331e-0a06-4bea-b52b-a55e132c079e` fresh直接（depth1/parent根）：created08:53:44.417Z、first08:53:44.433Z、last08:54:08.706Z；report mtime08:54:01.784Z；manifest generated08:53:33.778Z。
- 与P41对比：P41同4告警量级但无分步歧义清单：92,168 tokens、2/4正确；P42多花93,332 tokens（总计2倍）但达4/4。与P30四独立子比：P42少花155,094 tokens（45.54%）且同4/4质量。这是**同质量更便宜的离线流水线**；但跨批（P42新批 vs P30旧批）不是配对因果，n=4小探针，不含父编排、实时监控、延迟、美元或硬隔离。
- 证据：`prototype/delegation-child/evidence/p30-batch-ad2cd334/{manifest.json,p42-batch-report.json,p42-score.json}`；SHA：manifest `d725bee2…b40abb0a`、报告 `f20568ba…501e50275`、score `bbdbb86c…7152bab3`（完整值见复核包）。

## 3. 独立复核

- fresh subagent确认三SHA/新批生成时间/4告警范围02/03/05/06、4份格式词数58/60/67/66与数字锚3/2/3/2、正确4/4；子会话6个usage回合共185,500、8个工具调用均仅read各bundle/write报告/查大小；P30四子340,594重算一致；比例54.4637%、省45.5363%、超Q2门槛15,203；P41/P30旧证据未改。同意Q1 PASS/Q2 FAIL/H42 REFUTED及全部限定。唯一小瑕疵：case06首故障小时完单实为11后12，报告概括“12/hour”，不影响判定；预注册提到的`p42-run-meta.json`未产，已由manifest/日志补足证据链。
- 复核结果：这是新批n=4告警的机械探针；同质量且token较旧P30四子少45.54%只支持“本探针同质量、成本下降”，不能外推总体准确率/净收益/层级必要。

## 4. 对五维门禁“省”的更新

- P41（batch无清单）便宜但质量差；P42（batch+清单）保住4/4质量，成本仍为P30四子的54.46%（省45.54%）。说明**当前每告警独立子Agent并不是唯一高质量方案，batching+cautious checklist更便宜**；如果后续要证明层级必要，必须在同一新批上做配对对照，且把父编排/延迟/硬隔离算进去。
- 这个结果只过“质量+相对成本下降”这个局部组合，未过预注册50%档且不是端到端“省”门禁；总门禁仍看[FIVE-DIM-GATE.md](FIVE-DIM-GATE.md)。真实/半真实数据、OS硬隔离、真实DSH休眠唤醒、同质量总净收益仍未建立。未上传GitHub。
