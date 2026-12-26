# P45 独立复核包（真实NYC出租车：季节负二项模型）

- 待核结论：复用P44同一NAB CSV/SHA d8fa6f7f…32856d，前7224/末3096时序切分；weekday×half-hour 336桶训练均值 + 共享负二项离散度r在训练集MLE。输出：r=67.504516，trainTotalLL−63,503.7712、trainAvg−8.790666；留出平均NB loglik **−12.080495**，比P44 4态Poisson HMM −167.117527高 **155.037032 nats/窗**（预注册门槛≥100），Q1有效、Q2 PASS，H45 PASS；总耗时5.115s≤120s。
- 诊断（非主判据）：正态近似90%标准化残差覆盖=0.765827（参考0.85–0.95，未达）；残差lag1 ACF=0.965152（时间相关性仍强）；无fallback。故H45只说明季节NB明显优于原HMM，不等于真实世界完全保真/五维门禁通过。
- 证据`prototype/stat-sentinel-four-hmm/evidence/p45-taxi-nb-evidence.json` sha `f31798252f0e4cb61d8d7552f4945e58069786b02710473da24ef84bfd414d8a`；预注册`experiments/PILOT-045-real-taxi-negative-binomial.md`；代码`run-taxi-nb.mjs`。
- 方法疑点需核：训练MLE r≈67.5（高分散/更接近Poisson），但测试覆盖仅.766且ACF高；P45脚本按预注册样本均值+MLE。若独立重算仍同，报告“训练MLE过拟合/测试R变化”的界限；其他r值仅可作post-hoc诊断，不能改主判定。
- 独立检查：数据SHA/SHA分割；336桶均值；lgamma数值正确性（lnΓ整数核对）；r MLE/网格/golden；NB logpmf/留出平均−12.0805与差155.037；覆盖/ACF/fallback/预算；与P44值−167.117527一致且P44证据未改；给逐项PASS/FAIL/INCONCLUSIVE+反例，明确是否同意H45 PASS但绝对保真/校准仍不完整。
