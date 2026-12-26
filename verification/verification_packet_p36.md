# P36 独立复核包（k=8 跨异构真4态世界）

- 待核结论：H36要求G1/G2两世界在k=8、全新审计域、独立拟合3/4态并选4后，都过Q0≥95%、FA≤1%、60窗≥80%、全中位≤30、≤120s。实际G1 Q0/PASS但60窗FAIL，G2全PASS，故整体**REFUTED**（不是全失败；G2显示k8可修复不等间距世界）。
- G1证据`prototype/stat-sentinel-four-hmm/evidence/p36-k8-world-G1-evidence.json` sha `67dd4df1e7a4cca67d63056c41689d8d14ee2c54f002ed10f48a4dacc16ab16d`；配置k8/nFit80/nSelectTest1000/train1500/test2000/shift1000，域fit9000003c/select40/train41/test42/shift43，audit旧超集995,966、候选0交/内部0。拟合λ3=[12.0164,36.7987,73.0594]、λ4=[12.0155,36.0146,60.0299,83.9553]；选择1000/1000=100%；Δ*=23.9990433；阈值10.612820693/allowed7/trainFA7；FA12/2000=.6%PASS；60窗760/1000=76.0%FAIL；全中位27PASS；120/240=942/994；elapsed62.2198s≤120。
- G2证据`p36-k8-world-G2-evidence.json` sha `25dff152dce2fd6ac3cd0ffe471ca801e032741283451bed9ae07de7364ea2da`；域fit45/select46/train48/test49/shift4a，audit0/0。拟合λ3=[16.2934,55.2845,109.8506]、λ4=[16.0080,39.9802,71.9893,111.9700]；选择1000/1000；Δ*=32.0091518；阈值12.00405536/allowed7/trainFA7；FA11/2000=.55%PASS；60窗825/1000=82.5%PASS；全中位21PASS；120/240=969/999；elapsed66.3329s≤120；G2 world PASS。
- 对照P34 k4：G1 60窗64.1%→k8 76.0%（仍<80），中位36→27；G2 67.6%→82.5%，FA1.15%→.55%，中位36→21。k8改善两世界但只修复G2；G1失败非预算而是60窗不足。计划外k16/其他Δ未跑，本轮不改门槛。
- 预注册`experiments/PILOT-036-k8-heterogeneous-world-generalization.md`；代码`run-k8-world-generalization.mjs`、`world-rng.mjs`、`audit-fresh-domains.mjs`。
- 独立检查：两evidence SHA/旁文件；域审计0交/内部0；从各自fit结果验证λ/T/选择/Δ*=拟合4态相邻差中位；从trainingMaxStats重算阈值/allowed/trainFA；从alerts/delaysEver重算60/120/240、全中位；核FA（可重跑）、elapsed≤120；可行时完整内存重跑；给逐项PASS/FAIL/INCONCLUSIVE+反例，并明确是否同意G1 FAIL、G2 PASS、H36 REFUTED。
