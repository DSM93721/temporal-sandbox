# PILOT-032：always-on 对两个静默负例的额外调查成本

> 运行：2026-12-26（Asia/Shanghai） · 预注册：[PILOT-032-always-on-cost-probe.md](PILOT-032-always-on-cost-probe.md)  
> **判定：成本探针完成、独立复核5项PASS。** 对P30两个无告警case各加派1个fresh子Agent（每案一次），两子合计 **8 calls / 193,770 totalTokens**（billedInput190,573、output3,197、cacheRead180,096）。与P30原四告警子340,594 tokens机械相加为 **22 calls / 534,364 tokens**（跨运行、仅子会话、未含父/调度）。**这不是always-on净成本/净收益，不是普遍每次唤醒成本。** 未上传GitHub。

## 1. 做法

- 固定P30批次`e66804f1`的两个无告警case：case-02 `nominal_quiet`、case-04 `brief_spike_no_alarm`。P32对每案各派1个fresh always-on子Agent，仅读各自`sentinel-log.json`；prompt与P30调查者同schema/≤180词/≥2数字锚，但注明这是无告警巡检。输出写各自`always-on-report.json`（421B/657B），不改P30 `child-report.json`、`p30-score.json`。
- 只测额外子Agent成本；不评输出质量、不改P30 Q1–Q3。父不读hidden-key/不重评分。T0=06:59:27.990Z，T1=07:00:09.263Z；T0→最后报告写盘06:59:44.9584528Z=**16.968s**。

## 2. 观测

| case | always-on子会话 | calls | input(raw) | cacheRead | output | billedInput | totalTokens | 报告诊断（仅观察） |
|---|---|---:|---:|---:|---:|---:|---:|---|
| case-02 nominal_quiet | `0cab4b69…f979e5` | 4 | 5,286 | 89,600 | 1,390 | 94,886 | **96,276** | inconclusive |
| case-04 brief_spike_no_alarm | `dfe46ef6…37b56e` | 4 | 5,191 | 90,496 | 1,807 | 95,687 | **97,494** | arrival_burst |
| 合计 | 两直接子 | **8** | **10,477** | **180,096** | **3,197** | **190,573** | **193,770** | — |

- 两子日志均`parentSession=根会话`、`origin=subagent`、`delegationDepth=1`，工具路径只读各自sentinel/write各自报告，无交叉；压缩session logs逐字段复核一致。
- 与P30：原按告警四子=14calls/340,594 tokens。若对6案always-on各派1子，机械合计子token=340,594+193,770=**534,364**/22calls；但原四子与P32两子是**两次运行**，不是实际跑过一次always-on端到端。
- case-04 always-on调查者把短暂到达高峰认作arrival_burst（虽然未触发持续告警）。本探针不评正确性，但这提醒always-on可能多买到亚阈值事件识别，收益也未测；“少派2个调查”不等于净收益已证。
- 父`rel_metrics`根会话T0→T1：totalTokens+1,874,046、modelCalls+7、toolCalls+11；该窗同时含父写盘/调度与启动并发P31验证者，**不是纯P32父成本**，且根增量不含任何子token。

## 3. 证据与复核

- 证据`prototype/delegation-child/evidence/p30-batch-e66804f1/always-on-cost-evidence.json` sha256 `fbecfae2…b4feb`；两报告sha `7e5d93ca…23bdb`、`5052f947…77715`；预注册sha `de111899…a623e2`，文件写入时间早于T0/首个子会话。
- fresh subagent独立复核：证据/报告SHA匹配；从压缩日志重算两子每字段及direct-child parent关系；确认P30四份child-report/score未改；父T0/T1增量为7条父assistant/message之和、确未混入子token；两子token相加与534,364正确；三墙钟口径正确。**5项PASS，无FAIL**。
- 限制：仅2个静默case、每次1子、同机同权限；没测父/调度、人工/其他always-on策略、质量/正确率/美元账单、真实休眠或硬隔离。只能报“本探针额外直接子会话观测成本”，不能写always-on净成本或P30净节省。仍不上传GitHub。
