# PILOT-032（预注册）：always-on 对两个静默负例的额外调查成本探针

> 预注册时间：2026-12-26（Asia/Shanghai），运行前冻结。P30已测按告警派4/6；本探针补“若always-on对静默案也各派1个调查者”的实际token/调用数，**只测额外子Agent成本**，不测净收益、质量或准确率；不改P30原score/判据，不上传GitHub。

## 1. 假设与范围

- **H32**：P30两个无告警case（batch e66804f1 case-02 nominal_quiet、case-04 brief_spike_no_alarm）若被always-on策略各派1个fresh子Agent，仍会产生可观测的额外模型token/调用/墙钟；这会量化“静默0次唤醒”至少省下的子Agent成本下界（不含父/调度开销，也不含收益）。
- 子Agent只读对应`sentinel-log.json`（内含alarm:false与遥测）；prompt统一说明这是always-on无告警巡检、只用该遥测诊断、证据不唯一支持标准故障时输出inconclusive、写`always-on-report.json`、≤180词/≥2条带数字证据、final仅DONE bytes。只测成本；不将输出诊断计入P30 Q1–Q3，也不修改`child-report.json`/`p30-score.json`。
- 不模拟父调度/阈值成本、不测人工基线、不比较回答质量；因此不能由此声称整个always-on净收益或P30系统净节省。仍同机同权限、无真实休眠/硬隔离。

## 2. 固定配置与预算

- 两个case路径固定为P30批次`evidence/p30-batch-e66804f1/case-02/sentinel-log.json`与`case-04/sentinel-log.json`；每个仅1个子Agent一次，不重试/不追加。输出分别写同目录`always-on-report.json`。
- 记录：启动前/后`rel_metrics(write:false)`（只作父会话观察）；完成后从压缩session logs按子会话label/窗口抓取每个P32子Agent的assistant调用数/totalTokens/billedInput/output/cacheRead/首末事件与时长；记录T0→最后报告写盘墙钟。
- 预算：2个fresh子Agent、总墙钟目标≤3分钟、最多一次并行；若失败/超时保留部分并标INCONCLUSIVE，不重试。仅观测成本，不设通过/失败质量门槛。

## 3. 产物

- 证据`prototype/delegation-child/evidence/p30-batch-e66804f1/always-on-cost-evidence.json`（含子会话聚合、与P30原4子对比、限制）；结果并入`experiments/PILOT-032-always-on-cost-RESULTS.md`或P30结果附录。
- fresh复核可读证据/会话日志重算子成本；不把3个样本的外推写成普遍值。
