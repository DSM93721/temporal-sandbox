待核结论（只核查以下6条，不沿用主代理结论）：
1. P26 evidence sha256=d7e3848bd1eb1d574219a9b4b63efa8fa135857ef3141d8c0c14a5e118167396；elapsedMs≈101187.81≤120000；fitMs≈28741.56。
2. 第六域fit/train/test/shift=200/2000/4000/1000、7200 seeds全唯一；与旧THREE_DOMAINS最大前缀、P21、P23、P24、P25域交集均0；真实4态λ=[2,4,7,11]/停.95、k=8、t0=720 +3（总+24）。
3. 拟3态EM converged=true、33轮；λ̂=[23.3318906,55.0197713,87.9984827]、T对角[.9491896,.9226056,.9506814]；stationary=[.4741955,.2703596,.2554449]、mean=48.4177669、variance=758.8020280（均在sanity [40,56]/[600,950]内）；生成sanity mean48.4243681/var788.5783423（目标48/784）。
4. Δ等权{16,20,28,32}不含24；h=61.22483914443132、allowed=10、trainFA10；留出正常FA29/4000=.725%；60窗528/1000=52.8%、这些延迟中位34、变点前FA0、最终1000、120窗859/中位48、240窗990/中位55；normal/post平均ell=-2.4095848/+1.1030838。
5. 判定：Q1 PASS；Q2 REFUTED（率52.8%<80且中位34>30，虽FAR .725%≤1%）；Q4 PASS 101.188s≤120；未上传GitHub。不能拿120窗85.9%或正确3态k8当Q2通过。
6. four-k8.test.mjs 2项应全过。
原始源（<workspace>\research-temporal-sandbox\）：
- prototype\stat-sentinel-known-delta\evidence\four-k8-evidence.json、run-pilot-four-k8.mjs、four-rng.mjs、test\four-k8.test.mjs；
- 预注册 experiments\PILOT-026-k8-four-state-misspec.md；报告 experiments\PILOT-026-RESULTS.md。
请独立校验SHA与耗时、从原始数组重算n/中位/率/FAR/变点前/终检与长视界；确认k=8、Δ不含24、等权logmeanexp-log4、0.5% allowed10、严格首次告警；拟合为真实四态k8种子的200条fit、3态拟合，非复用P25；判定Q2 refuted；运行four-k8.test.mjs。不要修改文件、不要重跑覆盖evidence的脚本。返回PASS/FAIL、关键独立数字和测试结果。

