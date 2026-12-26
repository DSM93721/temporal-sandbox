待核结论（只核查这6条，不沿用主代理结论）：
1. P20 evidence sha256 = 4a810fb77e53bc4c3323c0c1686d57a05801ac354a31d4a156913ee592137ce0；elapsedMs≈65214.53≤120000。
2. k=2/4/8（均converged=true；迭代12/9/7轮）的拟合λ/k分别为[1.998204,6.002557,10.007741]/[2.000050,6.000841,10.005707]/[2.000593,6.000954,10.002689]；T最大对角偏差≤.00071、最大非对角偏差≤.000926，均过预注册门槛(.30,.02,.01)。
3. 各k阈值 h=[11.45575364840222,11.649741224323817,12.280962210556154]，allowed均=5、trainFalseAlarms均=5；留出正常falseAlarms=[8,20,11]/2000（.40%,1.00%,.55%）；+3 60窗检出=[360,479,498]/500（72.0%,95.8%,99.6%）；这些延迟中位=[26,18,10.5]；变点前FA=[0,0,2]；最终检出=[500,500,498]。
4. Q2主臂k=4：留出FA20/2000=1.00%（≤1.0%上限，压线）；60窗479/500=95.8%（≥80%）；被检出者中位18（≤30）。因此Q2应判PASS，但FAR在1.0%上限不是0.5%。
5. k=2虽中位26≤30，但率360/500=72%<80%，不达标；k=8达标但非最小；预注册集合内最小达标k=4。原k=1未被本实验重放/修复；本实验是新有效观测率世界、已知原单位Δ=3 oracle、同种子域前缀。
6. 正常/漂移后平均ell：k2 [-.7870146,+.3167079]，k4 [-1.6602714,+.6681981]，k8 [-3.4048607,+1.3946638]；拟合生成sanity均值/方差与目标相容；rate.test.mjs 3项应全过（PTRS均值/方差、缩放生成器、single CUSUM逐窗等于P17 known）。
原始源（<workspace>\research-temporal-sandbox\）：
- prototype\stat-sentinel-known-delta\evidence\rate-doseresponse-evidence.json、run-pilot-rate.mjs、single.mjs、rate-rng.mjs、test\rate.test.mjs；
- 预注册 experiments\PILOT-020-effective-rate-dose-response.md；报告 experiments\PILOT-020-RESULTS.md。
请独立校验哈希；读原始 JSON 从 delaysWithin/delaysEver 重算三k的n/中位及检测率、从threshold/train max?至少核对校准字段与严格首告警；运行 rate.test.mjs；检查 run-pilot-rate.mjs 是否真的按 kλ 拟合、H1加3k、0.5% allowed=5、每k独立阈值、FAR/中位判定无错；查任何会推翻Q2 PASS或剂量结论的反例。不要修改文件，不要重跑覆盖 evidence 的脚本。返回 PASS/FAIL + 关键独立数字 + 测试结果。

