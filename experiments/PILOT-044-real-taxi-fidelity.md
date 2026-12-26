# PILOT-044（预注册）：真实计数数据上的“真”门禁——4态泊松HMM对NYC出租车30分钟计数

> 预注册时间：2026-12-26（Asia/Shanghai），训练/测试评估前冻结。P1–P43主要合成Poisson/队列；用户纠正后回到大目标，本轮检查“真”维度：我们用的4态恒定率Poisson HMM能否在真实公开计数上做留出预测。不是完整Agent造世界；只是现有统计世界核心模型的外部保真探针。

## 1. 数据与固定切分

- 数据：Numenta Anomaly Benchmark (NAB) 公共文件 `data/realKnownCause/nyc_taxi.csv`；来源`https://raw.githubusercontent.com/numenta/NAB/master/data/realKnownCause/nyc_taxi.csv`；本地`research-temporal-sandbox/data/nyc_taxi_NAB.csv`，SHA256 `d8fa6f7f0734bf5c8be12c52a94e20a82664c397d9dec4449156bd453d32856d`，265,771B，10,320行（timestamp,value），2014-07-01 00:00至2015-01-31 23:30，30min间隔的整数count。
- 按时间顺序：前70% = **7224**点训练，末30% = **3096**点测试（不shuffle、不选最佳random seed、不改数据排异常）。数据含真实周/日季节与异常，不剔除测试异常；测试就是真实分布。

## 2. 模型/基线

- **HMM**：4态齐次Poisson HMM（无时变协变量/季节项）；在训练序列上用Baum-Welch估计λ/T，初始λ由训练计数经验分位数，T为对角0.85/其余均匀，maxIter160、tol1e-7、patience2；用**数值稳定的缩放发射**（每窗减去跨状态log-emission最大值，似然补回max）避免高计数下溢。无外部真值，不能用测试拟合。
- **iid Poisson基线**：λ=train均值，对测试每点算Poisson loglik。
- **强季节基线**：weekday（Mon–Sun）×30min时段（48窗）=336个桶，各自用训练中该桶的均值λ；测试按对应桶算Poisson loglik（缺桶若出现用train全局均值并记录）。它不使用测试标签，只利用真实日历周期。
- 指标：测试逐点一步预测log likelihood的平均 nats/30min（HMM用前向滤波预测；基线用固定均值pmf）；越高越好。次要记录RMSE/MAE（若可稳定算后验预测均值）供解释，不替代主指标。

## 3. 假设/判据/预算

- **H44**：当前4态恒定率Poisson HMM对真实出租车计数具有可用保真，留出平均预测loglik严格优于iid Poisson和weekday×half-hour季节基线（两个都超过）。
- Q1：HMM训练成功、参数有限、T行和1、测试loglik有限；某点预测概率为0/数值失败→INCONCLUSIVE。
- Q2（主判据）：`meanLL_HMM > meanLL_iid` 且 `meanLL_HMM > meanLL_seasonal`。若成立，H44 PASS（仅该真实数据/该指标）；若任一不成立，H44 REFUTED（当前简单恒定率HMM不足以作为真实数据保真模型，需要时变/季节或更多观测结构）。不放宽/不选模型回看测试。
- 预算：数据已在本地；训练+评估+写证据≤120s（Node performance.now，不含下载）。一次运行不重试、不调参数救场。计算若因数值不稳定失败，保留失败并标INCONCLUSIVE，不能挑成功seed。
- 产物：`prototype/stat-sentinel-four-hmm/run-taxi-real-fidelity.mjs`；证据`evidence/p44-taxi-fidelity-evidence.json/.sha256`；结果`experiments/PILOT-044-RESULTS.md`；fresh subagent独立复核SHA/切分/训练参数/基线/预测loglik/预算。仍不上传GitHub（数据保留本地，来源公开）。
