待核结论（只核查以下6条，不沿用主代理结论）：
1. P25 evidence sha256=1b8f89b64770fb3bfec3878a025bc419857fd0a292847c47f20abb705ea9b2dd；elapsedMs≈108743.0487≤120000；fitMs≈35769.2754。
2. 第五域fit/train/test/shift=200/2000/4000/1000、7200 seeds全唯一；与旧THREE_DOMAINS最大前缀及P21/P23/P24域交集0；真实仍4态λ=[2,4,7,11]/停.95、k4、t0=720 +3（总+12）；仅fit样本从P24的400降为200。
3. 拟3态EM converged=true、46轮；λ̂=[11.2092579,26.8378776,43.9969105]；stationary=[.4540862,.2935014,.2524124]、mean=24.0722888、variance=201.6544624（均sanity内）；生成sanity mean24.0626586/var208.1342533（目标24/208）。
4. 等权Δ={8,10,14,16}不含12；h=39.69104941160394、allowed=10、trainFA10；留出正常FA23/4000=.575%；60窗363/1000=36.3%、这些延迟中位38、变点前FA0、最终1000、120窗749/中位61、240窗966/中位77；normal/post平均ell=-1.2759048/+.4990655。
5. 判定：Q1 PASS；原及时门槛FAIL（率36.3%<80且中位38>30，FAR .575%≤1.0）；按H25“误报守住且(率<80或中位>30)”复现成立。Q4 PASS 108.743s≤120s；未上传GitHub。不得把复现失败写成及时通过。
6. four-confirm.test.mjs 1项应过。
原始源（<workspace>\research-temporal-sandbox\）：
- prototype\stat-sentinel-known-delta\evidence\four-confirm-evidence.json（sha above）、run-pilot-four-confirm.mjs、four-rng.mjs、test\four-confirm.test.mjs；
- 预注册 experiments\PILOT-025-four-state-misspec-confirm-budgeted.md；报告 experiments\PILOT-025-RESULTS.md。
请独立校验SHA、时长≤120、原始数组重算n/中位/率/FAR/变点前/最终；确认为第五域独立拟合(200)而不是复用P24模型；检查Δ不含12/等权logmeanexp-log4/0.5% allowed10严格首告警；判定复现/原门槛与是否上传；运行four-confirm.test.mjs。不要修改文件或重跑覆盖evidence的脚本。返回PASS/FAIL、关键独立数字与测试通过数。

