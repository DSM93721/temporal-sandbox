# 验证包：P53/P54 Twitter 升级（≤15行）
1. 待核：P53 条件AR升级合并10/12事件、outside156/10973=1.4217%、延迟中位22、44TP/156FP→Q2FAIL。
2. 待核：P54 冻结P53均值+过去残差在线方差，合并10/12、outside93/10973=.8475%、延迟中位22、33TP/93FP→Q1–Q4 PASS（开发后，非独立确认）。
3. 源：`research-temporal-sandbox/experiments/PILOT-053-twitter-ar-upgrade.md`、`PILOT-054-twitter-ar-online-upgrade.md` 及对应RESULTS.md；脚本 `prototype/stat-sentinel-four-hmm/run-twitter-ar-upgrade.mjs`、`run-twitter-ar-online.mjs`。
4. 数据同P52：9条NAB Twitter 30min合成、前50%训练/后50%测试、标签只掩码/评分；P52 evidence SHA `f41b8ca2…f770`。
5. P53模型：λ=.5基线、C=1、lags[1,2,48,336]、条件正常训练窗599–848；r格点{0.5..256}、b{-0.05,0,0.05}、4轮坐标上升；p<3e-5。
6. P54在线：W=168、q90(|z0|)/1.645、scale∈[1,2]、V0=μ+μ²/r0、Vt=c²V0，滚动输入z0；warm start训练末168正常窗；不重选阈值。
7. P53证据SHA期望 `635cabc6cfb94b143a40271b9daaf8689e97e75eedca9f3a380ed1439459007d`；P54期望 `cd1ec916600dba833b9ac31b9ababd956933318b62ada3f90878a660847f61c3`。
8. 请独立复算：P53的10/12、TP44/FP156/outside1.4217/延迟中位22、r/betas/预算；P54的33/93/126、outside.8475、10/12、延迟/中位22、scale与r范围、P53均值是否冻结。
9. 重点反例：UPS在P53/P54均0/1事件且全FP；外部测试已见（非独立确认）；不得把H54写成总门禁通过。
10. 只接受文件/独立复算verdict：APPROVED/REJECTED+分项与关键反例，不改文件。
