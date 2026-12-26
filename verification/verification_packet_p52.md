# 验证包：P52 外部 Twitter 计数盲评（≤15行）
1. 待核：P52按预注册在9条NAB Twitter count序列上盲评，合并事件召回11/12、窗外告警163/10973=1.485%、延迟中位25、PASS Q1/Q3/Q4但Q2 FAIL→H52 REFUTED。
2. 源：`research-temporal-sandbox/experiments/PILOT-052-twitter-external-validation.md`、`PILOT-052-RESULTS.md`、`prototype/stat-sentinel-four-hmm/run-twitter-external.mjs`。
3. 数据：`data/nab_twitter/Twitter_volume_{AAPL,AMZN,CRM,CVS,FB,GOOG,IBM,KO,UPS}.csv`（15902/15831/15902/15853/15833/15842/15893/15851/15866行，严格300s间隔），`data/nab_twitter_labels.json` 源文SHA256 `1e1fbc46…`。PFE 403未取得、未纳入。
4. 设计：每连续6个5min合成30min；中点映射weekday×halfhour；每序列前floor(50%)训练/后50%测试；训练剔除历史标签窗；μ_b=0.5rawBucketMean+0.5halfhourMean（缺失回退halfhour，μ≥.05）；正常训练NB MLE r；两尾p<3e-5告警；可观测延迟从max标签起点/测试起点至首告警。
5. 证据期望SHA `f41b8ca236e0266201b8c75853f55f2e08c035c801c69b600f82d18a5d19f770`。
6. 请独立复算：解析/行数/间隔、聚合与切分、训练掩码、9序列r、测试事件重叠数12、TP72/FP163、outside1.485%、recall11/12、延迟中位25、总告警235和Q1–Q4判定。
7. 检查：没有测试标签进入拟合/阈值；PFE排除和λ收缩披露；未用外部结果调参；计时7.644s≤240s；不声称五维总门禁。
8. 反例边界：UPS 0/1事件且17FP；外部误报失败，不能称为确认/普适。只接受文件/独立复算verdict：APPROVED/REJECTED与分项。
