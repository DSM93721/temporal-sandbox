# 验证包：P46/P47 真实出租车动态预测（≤15行）
1. 待核：P46 留出 meanLL=−8.7278216846、覆盖=.8271963824、ACF=.5570397447，Q3/Q4 FAIL。
2. 待核（复核后修正口径）：P47 留出 meanLL=−8.1103903891、覆盖=.9018087855、ACF=.3950838812，Q1–Q4 PASS；测试已被P46看过。修正前 rt-z 滚动窗数值保留为反例。
3. 源：`research-temporal-sandbox/data/nyc_taxi_NAB.csv`（期望SHA256 d8fa6f7f…32856d），前7224/末3096顺序切分。
4. 源：`prototype/stat-sentinel-four-hmm/run-taxi-dynamic-nb.mjs`、`run-taxi-seasonal-ar-online.mjs`；结果 `evidence/p46-taxi-dynamic-nb-evidence.json` sha a378fb79…f7344，`evidence/p47-taxi-seasonal-ar-online-evidence.json` sha95a95d34…c186ff（修正后）；另审计 evidence/p49 sha f970dff2…f43f11。
5. 预注册：`experiments/PILOT-046-taxi-dynamic-nb.md`、`PILOT-047-taxi-seasonal-ar-online-cal.md`；报告：对应RESULTS.md。
6. 请独立重读原CSV/脚本/evidence：重算行数、SHA、P45基线、P46/P47 meanLL、覆盖（|z|≤1.645）、lag1 ACF及Q门槛判定。
7. P45基线：meanLL −12.0804953434、覆盖 .7658268734、ACF .9651524128（源p45 evidence）。
8. P46模型：β=0、φ=.94、r=600，μ_t=μ_b exp(φe_{t−1})；请独立抽算/重放若干窗和训练选择。
9. P47模型：r0=600，betas=[.9909561142,−.0930075741,.0498060214,.0202496978]，lags[1,2,48,336]；W=168、scale=clip(q90|z_base|/1.645,1,2)，滚动窗用基准V0-z；P49 83告警=61TP/22FP、事件3/4、outside .9121%、延迟中位36。
10. 反例/边界：两轮同用同一留出，P47非原始干净确认；这是一 步条件预测，不是多步模拟/异常检测/端到端净收益；P47用训练均值与研究者选特征。
11. 判定：只接受来自文件/独立复算的 verdict；指出任何数字、代码口径、预算或泄漏问题；不要沿用主代理结论。
