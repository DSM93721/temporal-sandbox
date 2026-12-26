# 验证包：P51稳定基线操作点（≤15行）
1. 待核：P51冻结P50模型（正常训练6873行/r=85.88234378/336桶均值），用α=3e-5两尾NB告警：249告警=229TP+20FP；4/4事件；窗外20/2412=.829%；可观测延迟11/26/38/85中位32。
2. 关键限定：α来自P50同测试诊断扫描；可观测延迟把测试开始前已起始的截断事件从测试起点计；必须标“开发后操作校准，非独立确认”。
3. 源：`experiments/PILOT-051-taxi-operational-stable-alarm.md`、`PILOT-051-RESULTS.md`、`prototype/stat-sentinel-four-hmm/run-taxi-stable-operating-point.mjs`。
4. 数据/标签同P50：CSV SHA d8fa6f7f…32856d、7224/3096；NAB标签源文SHA1e1fbc46…、4测试重叠事件、684标注窗/2412窗外。
5. 证据期望SHA `94faed7a0067a254a89a4fb5b0859d90ac451519088ee2210478ad8c0c23473c`。
6. 请独立复算：冻结模型是否与P50一致；249/229/20、precision91.968%、within33.48%、outside.829%、四事件首告警/可观测延迟/中位32与原口径61.5；Q1–Q4判定。
7. 反例检查：P51不是未触碰确认；阈值选择用测试；不得写总门禁通过/每个事件≤24h（最慢85窗）；延迟定义已预注册并同时报旧口径。
8. 只接受文件/独立复算verdict；给总体APPROVED/REJECTED及分项。
