# P44 独立复核包（真实NYC出租车30分钟计数上的4态Poisson HMM保真探针）

- 待核结论：公开NAB `nyc_taxi.csv`（10,320点，30min）SHA `d8fa6f7f0734bf5c8be12c52a94e20a82664c397d9dec4449156bd453d32856d`；按时间前7224训练、末3096测试。4态齐次Poisson HMM稳定缩放Baum-Welch拟合：λ=[3561.19,9090.37,16842.68,23114.72]，对角[.8706,.6480,.8824,.8743]，53轮收敛，trainAvgLL=-135.7684。
- 留出一步预测平均loglik：HMM **-167.1175**；iid Poisson(train均值15359.038) **-2084.3642**；weekday×half-hour 336桶季节Poisson **-462.7141**（无fallback）。HMM比iid高1917.2466 nats/窗、比季节高295.5966 → 预注册相对判据 Q1valid=true/Q2=true，H44按比较判据 PASS；耗时2.1236s≤120。
- **实质性解释必须同时写**：预注册相对比较PASS，但绝对保真未建立：HMM平均loglik -167.1175 nats/30min，逐窗25%分位-219.35、min -3506.51；Poisson oracle μ=x平均-5.6059；独立post-hoc NB基线（非预注册）平均约-10.55 → HMM绝对概率拟合极差。训练mean15359、variance47,177,585、overdispersion3071.65；HMM平稳边际方差43.64M接近但ACF .9258<实际.9692。故“真”门禁仍未通过；不能称H44可用于真实数据保真。
- 证据`prototype/stat-sentinel-four-hmm/evidence/p44-taxi-fidelity-evidence.json` sha `cf9a93b890530808b809238516d0eef0d5b78a57c8ab42b461aa111bcea075db`；预注册`experiments/PILOT-044-real-taxi-fidelity.md`；代码`run-taxi-real-fidelity.mjs`、`generic-em-stable.mjs`。数据来源URL/本地路径/SHA在证据。
- 初版脚本decision检查不存在的fit.trainLogLik导致q1valid=false；已修为fit.totalLogLik并重跑，数值同（train -980,791.0199 finite），仅decision修正；旧失败证据被覆盖且无外部依赖。
- 独立检查：数据SHA/行数/时间range；按时间切分7224/3096；重新拟合HMM或核对λ/T/收敛；独立算HMM留出loglik及iid/weekday×slot基线、逐点数组、均值、差值；验证Q1/Q2与绝对loglik过低的警告；时间≤120s；确认没有测试拟合/数据泄漏；给逐项PASS/FAIL/INCONCLUSIVE+反例，明确是否同意“预注册相对PASS但绝对不可用/真门禁未通过”。
