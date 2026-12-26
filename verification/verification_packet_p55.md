# 验证包：P55 PFE 未参与设计的盲评（≤15行）
1. 待核：P54规则在全新PFE序列上1/1测试事件检出、窗外FP=1/1256=.0796%、延迟34窗、Q1–Q4 PASS（仅单序列/单事件）。
2. 数据：`data/nab_twitter/Twitter_volume_PFE.csv`（15,858行、全300s间隔、2643个30min窗），SHA应见evidence；标签 `data/nab_pfe_labels.json`（4窗，3在训练、1在测试）。
3. 分离：PFE为NAB第10条，未被P52–P54使用；加入PFE标签时保留原9条 `data/nab_twitter_labels.json` SHA=5caa0a16…以维持P52–P54证据有效性。
4. 固定规则：P54流程（λ=.5基线、AR lags[1,2,48,336]、条件训练MLE r/b/φ、W=168基准z0在线方差c∈[1,2]、α=3e-5、可观测延迟）；测试前50%/后50%；训练剔除历史NAB标注窗；未调参/未改阈值。
5. 证据期望SHA `49c52c89aa58e1ee9e868bcd502fb5d065f4a09e9add8dbf229d4c518960055f`。
6. 请独立复算PFE解析/间隔/聚合/切分/标签掩码、r/b/φ、测试1个事件、TP/FP、outside1/1256、延迟34、预算75.502s≤240、Q1–Q4判定。
7. 重点反例：只1个测试事件、n=1不能证明召回率/普适；不能称独立总门禁；测试标签不进拟合；若PFE曾参与设计则不成立（检查P52–P54未出现PFE）。
8. 只接受文件/独立复算verdict：APPROVED/REJECTED+分项；不改文件。
