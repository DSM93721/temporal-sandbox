待核结论（只核查以下6条，不沿用主代理结论）：
1. P22 evidence sha256=d8a244e5da8537042b76e10bc7fb2d3756c259be053f0f79d910a0bd5654a556；elapsedMs≈70706.26≤120000。
2. 输入确实为P21冻结拟合/新种子：P21 evidence sha=6eaf3c34cdb440df7bd50142aef9063c212a00ad586539c15c9bb0ec6c046d5c；model λ=[7.9940391,24.0064811,39.9997836]、T同P21；本臂Δ集合={4,8,16,20}，不含真值12；两臂train同2000流、allowed=10、trainFalseAlarms=10；未另拟模型、未上传。
3. M主臂{4,8,16,20}等权：threshold=11.646866216706993；留出正常FA19/4000=.475%；1000条+3流60窗首次检出773（77.3%）、这些延迟中位17、变点前FA0、最终1000；120窗926/中位22、240窗997。
4. D诊断单δ=8：threshold=11.8715424789279；FA18/4000=.45%；60窗838（83.8%）、中位17、变点前1、最终999；仅诊断，不是主臂。
5. 与P21含真U配对1000条漂移：both773、onlyMisspecified0、onlyTruthInGrid87、neither140；P21 U总60窗860。M的60窗77.3%<80%，即使FAR .475%≤1.0%、中位17≤30，Q2必须REFUTED；不得用D或120窗回填。
6. M正常/变点后平均ell=-.6843242338/+.4730544609；D=-1.1459912585/+.4325835359；misspec-delta.test.mjs 1项应过。
原始源（<workspace>\research-temporal-sandbox\）：
- prototype\stat-sentinel-known-delta\evidence\misspecified-delta-evidence.json（sha above）、run-pilot-misspec-delta.mjs、evidence.mjs、test\misspec-delta.test.mjs；
- 冻结 reference prototype\stat-sentinel-known-delta\evidence\independent-rate-evidence.json；预注册 experiments\PILOT-022-misspecified-delta-grid.md；报告 experiments\PILOT-022-RESULTS.md。
请独立校验哈希；直接读原始JSON重算 M/D各delaysWithin n/中位、delaysEver/终检、FA、阈值/allowed；检查run-pilot-misspec-delta.mjs确实使用{4,8,16,20}不含12、等权logmeanexp-log4、冻结P21拟合、各臂阈值独立、严格首告警与延迟；从P21 alerts重算配对表；运行 misspec-delta.test.mjs；找推翻Q2 REFUTED或配对/数字的反例。不要改文件、不要重跑会覆盖evidence的脚本。返回 PASS/FAIL、真实n/中位等关键数字与测试结果。

