待核结论（只核查以下6条，不沿用主代理结论）：
1. P24 evidence sha256=407f94b2f893f217dc972257854db8344791a3618562ce92d50ac6a5c8380003；elapsedMs≈139725.906>120000；fitMs≈84061.02。
2. 第四域规模400/2000/4000/1000、7400 seeds唯一；与旧THREE_DOMAINS最大前缀及P21/P23域交集均0；真实4态λ=[2,4,7,11]/停.95、k4，shift t0=720 +3（总+12）。
3. 拟3态EM converged=true、45轮；λ̂=[11.2188964,26.8674098,43.9923908]、T对角[.9391901,.9113851,.9496941]；隐含stationary=[.4573366,.2935312,.2491321]、mean=23.9771547、variance=200.6760591；生成sanity mean23.9757697/var207.2747358（真目标24/208）。
4. 主臂Δ={8,10,14,16}不含12：h=40.72410662957，allowed=10、trainFA10；留出正常FA21/4000=.525%；+3 60窗309/1000=30.9%、这些延迟中位39、变点前FA0、最终1000、120窗709/中位65、240窗973/中位81；normal/post平均ell=-1.2745240/+0.5014061。
5. 判定：Q1 PASS（sanity）；Q2观测REFUTED（率30.9%<80、中位39>30）；Q4 FAIL（139.73s>120s）。按P24预注册“超时→INCONCLUSIVE”，整轮只能INCONCLUSIVE/不能当预算内确认；不得改判PASS或隐藏超时。
6. four.test.mjs应2项全过；未上传GitHub。
原始源（<workspace>\research-temporal-sandbox\）：
- prototype\stat-sentinel-known-delta\evidence\four-misspec-evidence.json；run-pilot-four-misspec.mjs、four-rng.mjs、test\four.test.mjs；
- 预注册 experiments\PILOT-024-four-state-misspec-at-k4.md；报告 experiments\PILOT-024-RESULTS.md。
请独立校验SHA、时长是否超120、原始数组重算n/中位/率/FA、确认拟合为3态拟合真实4态种子且Δ不含12、EM轮次/参数；查任何数字/口径/判定反例（尤其是是否真的超时、是否应标INCONCLUSIVE）；运行four.test.mjs。不要修改文件，不要重跑覆盖evidence的脚本。返回PASS/FAIL、关键独立数字与测试结果。

