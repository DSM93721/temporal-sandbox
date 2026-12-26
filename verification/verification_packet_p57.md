# 验证包：P57 早期起点10序列/18事件（≤15行）
1. 待核：P57前35%训练/后65%测试、10条Twitter，沿用P54；18事件检出14（77.78%）、窗外111/15715=.7063%、TP40/FP111/precision26.49%、可观测延迟中位33.5、elapsed50.109s、Q1–Q4 PASS（开发稳健性）。
2. 数据：10条 `data/nab_twitter/Twitter_volume_{AAPL,AMZN,CRM,CVS,FB,GOOG,IBM,KO,UPS,PFE}.csv`；标签合并 `data/nab_twitter_all10_labels.json`；原9条/PFE标签文件单独保留哈希。
3. 源：`experiments/PILOT-057-twitter-early-origin.md`/`PILOT-057-RESULTS.md`；`prototype/stat-sentinel-four-hmm/run-twitter-ar-early.mjs`；`evidence/p57-twitter-early-evidence.json`。
4. 期望证据SHA `029811599f3cf56e9309700a7ad09198239049a0ba6d3d35f54d36f569436f4f`。
5. 请独立复算：6点聚合/前35%切分（cut923–927）/训练标签掩码normal726–926；条件窗331–590；λ/.AR/在线方差/α=3e-5未变；10条r/betas/LL。
6. 请独立复算TP40/FP111/总151、18事件14检出、outside.7063%、延迟中位33.5、precision26.49、Q1–Q4与预算30万ms。
7. 检查测试标签未进拟合/无阈值扫描/无P57新调参；P57只是不同切分稳健性，不是新鲜独立确认，18事件来自已见序列。
8. 反例：AMZN/CRM/GOOG/UPS各漏1，UPS仍FP15；不能声称稳定召回/总门禁；只接受文件/复算verdict APPROVED/REJECTED+分项，不改文件。
