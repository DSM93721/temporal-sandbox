# 验证包：P50 稳定季节基线异常检测（≤15行）
1. 待核：P50 剔除历史NAB标注异常后拟合稳定NB；测试4/4事件、延迟10/33/60/168中位46.5、窗外77/2412=3.192%→Q2 FAIL/H50 REFUTED。
2. 源：`research-temporal-sandbox/experiments/PILOT-050-taxi-robust-stable-anomaly.md`、`PILOT-050-RESULTS.md`、`prototype/stat-sentinel-four-hmm/run-taxi-stable-anomaly.mjs`。
3. 数据：`data/nyc_taxi_NAB.csv` SHA d8fa6f7f…32856d，10320行，7224/3096顺序切分；标签 `data/nab_taxi_labels.json` 源文本 SHA256 1e1fbc46…（4个测试重叠窗，684标注窗/2412窗外）。
4. 预注册运行前更正：有效性正常训练下限6900→6800，实际掩码351行/正常6873行；未改召回/误报/延迟判据。
5. 请独立重算：正常训练均值/桶计数、r MLE与训练LL、测试μ/r、两尾NB p<.001告警、TP/FP、4事件首告警与延迟中位。
6. 期望证据SHA `0453d9511e0c24c5fe7be5e4cc1378cbe858c16928e112b70dbe627d64661c28`。
7. 待核关键数：r=85.88234378、正常总LL=−59587.4926745、告警356=279TP+77FP、precision78.37%、within40.79%、outside3.192%、elapsed8.332s。
8. 独立检查标签只用于训练掩码/最终评分，未改阈值；报告已标开发后审计。
9. 边界/反例：阈值扫描α=3e-5的4/4/.829%/延迟中位61.5只是诊断，不是P50主判据，不得追认PASS；单测试已有前轮观察。
10. 只接受有文件/独立复算证据的 verdict；给PASS/FAIL与任何数字/口径反例。
