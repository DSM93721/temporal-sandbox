待核结论（仅以下 6 条；请只依据原始证据，不沿用主代理结论）：
1. 原始 P19 evidence 的 sha256 = b3807a33e143f04ba738c6e407a3637c6df5f8b8afeb27ddb49be0a49a808a60。
2. 六档名义α [.005,.01,.02,.05,.10,.20] 的 allowed=[5,10,20,50,100,200]；阈值 h=[11.57962084714664,10.677808529925647,10.178813171914426,9.164076903198268,8.366950481384329,7.647445131561167] 单调不增；训练 falseAlarms=allowed。
3. 六档留出正常（n=2000）falseAlarms=[6,24,44,107,227,452]；+3 60窗检出（n=500）=[209,240,254,279,300,314]；这些被检出者延迟中位=[37,37,36,32,31,30]；变点前 falseAlarms=[0,1,2,3,8,22]；各档最终检出=[500,499,498,497,492,478]。
4. 名义5%主臂：阈值9.164076903198268，正常FA107/2000=5.35%（≤10%），60窗检出279/500=55.8%（<80%），60窗数组 n=279 且中位32（>30）。因此 Q2 REFUTED，不能宣称5%买到及时性。
5. 名义20%：正常452/2000=22.6%，60窗314/500=62.8%且中位30；即便22.6%误报也未达60窗80%。原0.5%臂精确复现P17：阈值11.57962084714664、正常FA6、60窗209、中位37、最终500。
6. elapsedMs≈35306.92≤120000；Q1 PASS、Q2 REFUTED、Q3 PASS、Q4 PASS；同一组流、无新种子、oracle Δ=3；120/240不用于回填60窗。
来源（绝对路径，均在 <workspace>\research-temporal-sandbox\）：
- prototype\stat-sentinel-known-delta\evidence\frontier-evidence.json；脚本同目录 run-pilot-frontier.mjs + restart.mjs；测试同目录 test\frontier.test.mjs。
- 预注册 experiments\PILOT-019-false-alarm-frontier.md；报告 experiments\PILOT-019-RESULTS.md。
请独立：校验哈希，直接读 JSON 数组重算各档长度/中位、核对阈值/FA/检测率/列联字段；抽查 run-pilot-frontier.mjs 的确以 train max CUSUM 标定、以严格 S>h 首次告警并计延迟；运行 frontier.test.mjs（2项）；找任何口径/数字/判定反例。返回 PASS/FAIL + 你算出的关键数字（n、中位、哈希前12、耗时、测试通过数）；若发现5%实际满足两条及时门槛或Q2不应REFUTED，立即FAIL。不要修改文件、不要重跑会覆盖 evidence 的脚本。

