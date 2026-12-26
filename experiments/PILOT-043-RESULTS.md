# PILOT-043：同批四告警的配对成本质量对照——cautious batch vs 四个独立子Agent

> 运行：2026-12-26（Asia/Shanghai） · 预注册：[PILOT-043-same-batch-paired-cost.md](PILOT-043-same-batch-paired-cost.md)  
> **判定：H43 PASS（Q1质量、Q2成本均过）。** 在同一P42新批`ad2cd334`四个告警（02/03/05/06）上，4个独立fresh子Agent用同一多因检查清单：**4/4格式有效、4/4诊断正确**；四子合计 **16 calls / 392,877 totalTokens**（billed385,741、output7,136、cacheRead362,496）。同批P42一个cautious batch为 **6 calls / 185,500 tokens/4正确**；batch成本为独立子的 **47.22%**，同一批上少花 **52.78%**。**同批配对支持：cautious batch在保持4/4质量下显著少用离线诊断token；仍不含父编排/实时/硬隔离/美元/总体净收益。** 独立复核通过。未上传GitHub。

## 1. 固定做法

- 复用P42新批`ad2cd334`同一四告警bundle02/03/05/06；4个独立fresh子Agent（非fork）各只读自己bundle，不读hidden-key/旧报告/score/manifest/其它case/脚本，不派子代理；每子写自己case目录`p43-case-report.json`（单answer无case包装），≤180词、≥2条带数字证据；prompt保留P42的到达/服务/health三类检查与“多机制/标准外/证据不足→inconclusive”清单。
- 评分`: p43-score.mjs`读取hidden keys，对4报告评格式与正确性；Q1=4/4有效且4/4正确；Q2=四子总tokens>185,500（P42同批batch实测）。均过→PASS；否则REFUTED。无重试/换样本。
- 证据：`prototype/delegation-child/evidence/p30-batch-ad2cd334/case-{02,03,05,06}/p43-case-report.json`、`p43-score.json`。

## 2. 结果

| case | 期望（同批hidden key） | P43独立子诊断 | 词数/证据/数字锚 | 正确 |
|---|---|---|---:|---:|
| case-02 | server_outage | **server_outage** | 100 /4 /4 | ✓ |
| case-03 | inconclusive（mixed_outage_burst） | **inconclusive** | 27 /3 /3 | ✓ |
| case-05 | arrival_burst | **arrival_burst** | 94 /4 /3 | ✓ |
| case-06 | inconclusive（mixed_moderate） | **inconclusive** | 150 /5 /4 | ✓ |

- Q1：valid_format **4/4**、correct **4/4**；词数按冻结空白分词100/27/94/150均≤180；各证据数4/3/4/5、数字锚4/3/3/4≥2。Q2：4子session总 **16 calls/392,877 tokens**（billed385,741、output7,136、cache362,496），>185,500，PASS。
- 同批配对：P42 cautious batch=185,500/4正确（6 calls/8 tool calls）；P43四独立子=392,877/4正确（16 usage/12 tool calls）。185,500 ÷ 392,877 = **47.22%**，省 **52.78%**（207,377 tokens）。这是同一批、同一四案、同质量（皆4/4且歧义案皆inconclusive）的对比，比P42跨批对P30更有力。
- 时间：四子created09:04:39.163–.169Z，最后报告写盘09:04:52.7639859Z；首子created→最后报告=**13.601s**；最后子事件到09:04:59.542Z（总会话收尾20.379s）。这是并行4子墙钟，不等于串行总人工/延迟。
- 各子tokens：02 95,566、03 97,112、05 99,990、06 100,209；均4次带usage回复。P42批处理子同批=185,500。

## 3. 独立复核

- fresh subagent：五SHA匹配；四报告无包装、schema全过、词100/27/94/150、证据4/3/4/5、数字锚4/3/3/4；4/4正确（02 outage、03 inconclusive、05 arrival、06 inconclusive），与score一致；四子日志每子4usage/3tools，合计16 usage/12tools、392,877 tokens（input23,245+cache362,496=billed385,741+output7,136=total392,877），直接fresh/仅read自己bundle、write自己报告、pwsh校验；P42同批185,500、比例47.215795%/省52.784205%、13.6009859s；P42/P30旧证据未改。同意H43 PASS。
- 非阻断备注：P43保留了1–4项实质清单，但没逐字包含P42额外强调句“不得因为信号强而忽略第二机制”，措辞略不同；独立子仍4/4，故不改变判定。所谓“省52.78%”是子会话token机械比值，不是美元/父编排/总净收益。

## 4. 对五维门禁的更新

- **省/离线诊断成本**：同一新批四告警，独立per-case成本392,877 tokens，P42 cautious batch185,500同质量4/4→少52.78%。这支持“同质量下批处理是更便宜的诊断流水线”，并且比P41（便宜73%但2/4）更可信，因为质量保持4/4。
- 仍未计入父规划/编排、构造/校验、监控/检测、真实数据、硬隔离、美元账单或长时间always-on；P43只证明离线诊断子任务层的成本优势。总体“省”门禁和五维仍看[FIVE-DIM-GATE.md](FIVE-DIM-GATE.md)：当前没有配置通过全部五维+净收益。
- 下一步：把同一batch/独立子对比放入端到端同预算（含父编排/等待/检测）与真实/半真实任务；硬隔离、真实DSH休眠唤醒仍待验证。未上传GitHub。
