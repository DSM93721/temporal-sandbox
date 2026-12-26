待核结论（只核查这6条，不沿用主代理结论）：
1. P21 evidence sha256=6eaf3c34cdb440df7bd50142aef9063c212a00ad586539c15c9bb0ec6c046d5c；elapsedMs≈80289.28≤120000。
2. 新域fit/train/test/shift规模400/2000/4000/1000，共7400个新seed；freshSeedDomainsDisjoint=true，与旧THREE_DOMAINS最大前缀(400/1500/4000/1000) overlap=0。
3. 新域k=4 EM converged=true、9轮、fitMs≈16.97s；λ= [7.9940391,24.0064811,39.9997836]，λ/4=[1.9985098,6.0016203,9.9999459]（误差≤.30）；T对角[.9502177,.9495242,.9498554]（偏差≤.02）、非对角最大偏差≤.01。
4. U未知Δ混合{6,12,18}（同权）：h=11.600998610715525，allowed=10、trainFA10；留出正常16/4000=.40%，+3 60窗检出860/1000=86.0%，这些延迟中位18，变点前0，最终1000，120窗981、240窗1000。
5. K已知Δ=12 oracle：h=12.037436885772271，allowed=10、trainFA10；留出正常27/4000=.675%，60窗963/1000=96.3%，延迟中位19，变点前0，最终1000；120窗999。配对both860/onlyMixture0/onlyKnown103/neither37。U与K均满足 留出FAR≤1.0%、60窗≥80%、中位≤30，且FAR均≤.75%（更严裕量）。
6. 两臂平均normal/shifted ell：U -0.8704521423/+0.5602400827；K -1.6559944552/+0.6723463989；generatorSanity mean23.9476707/var195.0198027（目标24/194.6667）。独立test `independent.test.mjs`应2项全过。
原始源（<workspace>\research-temporal-sandbox\）：
- prototype\stat-sentinel-known-delta\evidence\independent-rate-evidence.json；run-pilot-independent.mjs、evidence.mjs、single.mjs、rate-rng.mjs、test\independent.test.mjs。
- 预注册 experiments\PILOT-021-independent-rate-unknown-delta.md；报告 experiments\PILOT-021-RESULTS.md。
请独立：校验哈希；直接读原始 JSON 从各 horizons["60"].delaysWithin、delaysEver、alerts 重算两臂 n/中位/率、从 calibration/threshold 核 allowed=10/trainFA；检查首告警严格>与实际FAR；核对新seed不交（可直接构造旧新域）及k4生成/拟合/Δ=3×4设置；运行 independent.test.mjs；找任何会推翻Q2/Q3 PASS的反例。不要修改文件，不要重跑覆盖 evidence 的脚本。返回 PASS/FAIL + 关键独立数字（尤其各数组真实n与中位）+测试结果。

