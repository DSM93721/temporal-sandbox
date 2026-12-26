# P29B 独立复核记录（fresh subagent verify-p29b-fresh）

- 结论：同意H29B在预算内REFUTED；未发现反例/口径错。
- SHA a065fdaa…ad143匹配；sourceModel λ4/T16与P29 stage1 fitted4逐位相等，拟合来源真实、stage2未oracle未重拟合。
- trainingMaxStats重算：allowed7、阈值12.314535402743541、trainFA7/1500=.0046667；alerts/delaysEver重算 detectedEver=1000、delay<60=762=76.2%、<120=958、<240=997、全检测者中位33、preFA0。
- 独立域审计：62个mjs、203个hex匹配，加入冻结域后59唯一；排除候选56域×12000=672000原始/671966唯一；候选4500内部0交、与prior0交。配置/Δ网格/真值排除/门槛均与预注册一致。
- 原始timing elapsedMs=117741.1299ms≤120000（余2258.87ms）；独立用冻结模型完整内存重跑训练/测试/漂移，逐位复现；内部102219.6814ms、含Node启动外部102854.733ms，均≤120s。
- 脚本node --check通过；four-HMM测试4/4通过。验证时P29B-RESULTS.md尚未写，已在此后补齐；不影响证据判定。
