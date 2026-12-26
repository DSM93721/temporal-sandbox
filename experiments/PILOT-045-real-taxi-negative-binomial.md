# PILOT-045（预注册）：真实NYC出租车上的负二项季节模型——“真”门禁的绝对保真改进

> 预注册时间：2026-12-26（Asia/Shanghai），训练/测试评估前冻结。P44显示4态恒定率Poisson HMM在NYC出租车计数上只过预注册相对判据（HMM−167.12 > 季节Poisson−462.71 > iid−2084.36），绝对预测仍极差；复核的post-hoc NB提示约−10.5。P45预注册验证一个更匹配真实计数世界的最小模型：weekday×half-hour均值（336桶）+共享负二项离散度r。这是真实数据“真”的模型改进，不是完整Agent世界/五维总成功。

## 1. 固定数据/切分

- 复用同一`research-temporal-sandbox/data/nyc_taxi_NAB.csv`（NAB URL，SHA256 `d8fa6f7f0734bf5c8be12c52a94e20a82664c397d9dec4449156bd453d32856d`，10,320个30min整数计数）；严格前7224训练、末3096测试（时间顺序，不shuffle/不剔除异常/不选种子）。与P44同切分以便比较。

## 2. 模型与训练

- **季节负二项（NB）**：对weekday(7)×half-hour(48)336桶，每桶均值μ_b=train该桶样本均值（只用训练）；共享离散度r>0在整个训练集上用最大似然一维搜索（log r网格或golden-section；NB pmf = Γ(x+r)/(Γ(r)Γ(x+1))·(r/(r+μ))^r·(μ/(r+μ))^x；数值用高精度lgamma）。不引入时间序列动态，只有日历均值+过离散。
- 测试对每点用其训练桶μ和训练r计算NB logpmf；按P44同口径平均 nats/30min窗。与P44保存的4态Poisson HMM留出平均loglik −167.1175273457比较（其证据/切分SHA可复核）。
- 次要诊断（不用于主判据）：用NB均值μ与方差μ+μ²/r算标准化残差z=(x−μ)/sqrt(variance)，报告|z|≤1.645比例（正态近似90%覆盖的参考范围0.85–0.95，仅诊断）；残差lag1自相关（看仍有动态/周期结构）。不把这两个事后参考范围作为主H45门槛。

## 3. 判据/预算

- **Q1有效性**：NB训练/测试loglik finite、r finite>0、336桶全部有训练数据（缺失应记录并fallback global mean；本数据应全有）。
- **Q2主判据**：`meanLL_NB − meanLL_HMM ≥ 100 nats/窗`（同一真实数据/切分；即NB预测概率相对至少高e^100）。这是预注册绝对改进量级门槛；达到说NB模型在该数据上明显优于原4态Poisson HMM。
- Q1且Q2→H45 PASS（仅该数据/该模型族/该指标：季节NB是更强的真实计数世界模型，可用于后续真实数据世界候选）；否则REFUTED（仍需更丰富模型）。不放宽/不换切分/不改测试。
- 预算：数据已在本地；训练r搜索+测试评估+写证据≤120s（Node performance.now，不含下载）。一次运行，不重试/不调阈值。结果`experiments/PILOT-045-RESULTS.md`；证据`evidence/p45-taxi-nb-evidence.json/.sha256`；代码`run-taxi-nb.mjs`；fresh subagent独立复核数据/SHA/参数/留出LL/覆盖/ACF/预算。仍不上传GitHub。
