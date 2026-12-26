# P29 独立复核包（只给结论声明与原始证据，不给预判）

- 待核结论1：P29 stage1 真4态世界4000/4000留出正常流选4态；真3态世界0/4000选4，故Q1/Q2按预注册通过。
- 待核结论2：stage2用stage1真4态EM拟合的k4（非oracle、未重拟合）评估：阈值11.75662692517284、allowed=10、留出FA16/4000=0.004；60窗内776/1000=0.776；全部检测者中位延迟33窗；三项分别PASS/PASS/FAIL/FAIL（FA/60窗/中位为三项）。
- 待核结论3：stage2计时156706.4769ms>120s；按预注册超时规则Q3为INCONCLUSIVE（且点估计未过80%/30门槛），不能称修复及时检出。stage1真4/真3分别66.980s/74.948s≤120。
- 原始证据与固定SHA：`prototype/stat-sentinel-four-hmm/evidence/four-model-selection-four-evidence.json` sha256 `201ae562ca34a8f4ff800b91f6bc3bf1930bad55e8e496dbc7eeb52339a3feb2`；`four-model-selection-three-evidence.json` sha256 `2320e2e3e2bb2ccfa06da7d0b4ea4d5f1685ddf8565d3b28c06daa9ba5a0af20`；`four-selected-detector-evidence.json` sha256 `f4fbd0b04854fa607d9340ed15ed91641cc20161b1cf573c5ab932a79ddaa781`。
- 预注册：`experiments/PILOT-029-fitted-four-state-em-model-selection.md`；代码：`prototype/stat-sentinel-four-hmm/{generic-em.mjs,hmm-evidence.mjs,run-model-selection.mjs,run-selected-detector.mjs}`。
- 独立检查项：SHA与旁文件；由perStream原始ll3/ll4重算Δ、BIC罚、计数；由alerts/delaysEver重算；确认k4来自fitted4参数且stage1选择率；跑泛化EM测试；特别扫描旧域/种子是否真正0交。
