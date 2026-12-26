# P39 独立复核包（只读≤512B告警包诊断充分性）

- 待核结论：6个全新平衡故障案例（2×arrival_burst/service_slowdown/server_outage、随机顺序）只把compact wake_report（348/346/346/346/346/348B≤512）给6个fresh子Agent，且prompt不给bundle/key/遥测。6/6报告schema/≤180词/≥2数字锚合格，但 **6/6诊断inconclusive、0/6正确** → Q1 PASS、Q2 FAIL，H39 REFUTED（按预注册“未告知模型的新鲜Agent只读告警包能基本诊断”的操作定义；不证明信息论不足或父子架构净收益）。
- 批次`prototype/delegation-child/evidence/p39-batch-504896c1/`：manifest sha `3a80f0535accd2ac7aeebb2d40516de36b1b70349eb8142fb50d9fa9ae810cf6`；score sha `f8eebe1035291ac0d43e0486a1193ddb9b93db87807bd5f98dc30361acc9e92a`。
- 期望隐藏标签（评分后）：case01 arrival_burst、02 server_outage、03 server_outage、04 service_slowdown、05 service_slowdown、06 arrival_burst；所有提交diagnosis=inconclusive。词数68/45/50/50/36/33、各3/3/3/3/3/2条证据、数字锚2/2/2/2/3/2、报告字节556/407/432/474/391/299。
- 由session logs直接子会话聚合：6个label Wake-only diagnose P39 case 01..06，合计 **23 calls / 510,320 totalTokens**（billed502,737、output7,583、cache485,632）；各case: 4/88,416、4/89,789、4/88,015、4/89,570、3/66,471、4/88,059。生成08:33:16.810Z→最后wake-only-report写盘08:33:42.9785594Z=26.1686s；末事件到08:33:50.359Z。
- 背景比较（非同案配对）：P30四个full-bundle子共14 calls/340,594 tokens（平均每子85,148.5）；P39六个wake-only平均每子85,053.3，量级几乎相同；不作因果/净省结论。
- **待核关键反例**：六wake数值签名按故障类完美分组；manifest/key_sha256可被枚举标签暴力映射（子会话未获manifest）；因此不能把0/6升级为“告警包信息论上不足”。需独立检查wake数值、标签映射与报告，确认仅操作H39 REFUTED。
- 预注册`experiments/PILOT-039-wake-only-sufficiency-ablation.md`；代码`p39-generate.mjs`、`p39-score.mjs`；证据含manifest/key/bundle/wake-only/report/score。待核检查：SHA/字节≤512；manifest无fault明文；wake-only不含fault标签；报告实际JSON/词数/证据/锚/诊断；scorer重算Q1 6/6、Q2 0/6；session logs重算六子token/calls/时长；未见读bundle/key的明显工具路径；P30/P32旧证据未改。可写%TEMP%只读脚本，不得改证据/联网。
