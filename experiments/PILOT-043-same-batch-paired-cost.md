# PILOT-043（预注册）：同一新批四告警上的配对成本质量对照

> 预注册时间：2026-12-26（Asia/Shanghai），运行前冻结。P42在新批ad2cd334四告警上用一个cautious batch Agent得4/4正确/185,500 tokens；P30旧批四独立子得4/4/340,594但跨批不同。P43在同一P42四告警上跑4个独立fresh子Agent，使用与P42 batch**同一到达/服务/health多因检查清单**，做同批配对比较。仍只测离线诊断token/正确性；不含父编排/实时/硬隔离/总净收益。

## 1. 固定输入/臂

- 共用P42新批`ad2cd334`告警case02/03/05/06（P42隐藏标签/评分已完成但本批子Agent不读旧报告/score/manifest/key；仍用同4个bundle）。**4个独立fresh子Agent（非fork）**，每个只读自己case的`bundle.json`，不得读hidden-key/其它case/旧p42报告/score/脚本，不派子代理。
- 每个prompt与P42 batch同粒度清单：逐项检查1) arrival相对300s/12h偏离；2) completions/服务间隔相对240s偏离；3) health_events server_down/up；4) 仅单一标准机制→相应故障，多个机制/标准外/不足→必须inconclusive；每条证据≥2条且至少2条含数字；每份≤180词；不因强信号忽略第二机制。
- 每子写自己case目录`p43-case-report.json`，schema为单answer `{"diagnosis":..., "confidence":..., "evidence":[...], "notes"?:...}`（不加case包装）；final只回DONE字节；无重试、不追加。4个可并行一次，父只给路径不读bundle/key。

## 2. 判据/预算

- **Q1质量**：4/4报告schema/≤180词/≥2数字锚有效且**4/4诊断正确**（对P42同批hidden keys；歧义案必须inconclusive）。只有4/4才算与P42同质量。
- **Q2配对成本**：4个独立子Agent session总tokens **>185,500**（P42同一批一个cautious batch Agent的实测总量）。若4/4且总token>185,500→H43 PASS：同一批上支持cautious batch在相同质量下更省；否则REFUTED（若只是token≤185,500，则独立子可能更便宜/持平，P42的成本优势不成立；若<4正确则独立子未达同质量）。
- 记录：4个session的calls/tokens（从压缩logs）、首末时间、报告mtime、总墙钟；对比P42185,500 tokens/4correct/1子，以及P30历史340,594/4correct（仅背景）。token不是美元；父编排/其它模型/真实数据/硬隔离未测；不宣称整体五维或净收益。
- 预算：4个fresh子Agent一轮，墙钟目标≤5分钟，不重试、不改清单/换案例。n=4小配对探针，不是总体准确率估计。

## 3. 产物

- `prototype/delegation-child/evidence/p30-batch-ad2cd334/case-*/p43-case-report.json`；评分`p43-score.json`（代码`p43-score.mjs`）；结果`experiments/PILOT-043-RESULTS.md`；独立复核用fresh subagent重读所有报告/session logs/P42证据重算Q1/Q2和限定。仍不上传GitHub。
