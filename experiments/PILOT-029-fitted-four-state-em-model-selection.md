# PILOT-029（预注册）：真正的3/4态 Poisson HMM EM 与正常数据模型选择

> 预注册时间：2026-12-26（Asia/Shanghai）。状态：运行前冻结。P28只证明oracle4上界；本实验实现并拟合一般状态数Baum-Welch，不调用或读取oracle4生成参数作为候选模型。GitHub不更新。

## 1. 假设与范围

**H29**：在正常（无变化点）的4320窗k=4流上，用同一批新正常流分别拟合3态和4态Poisson HMM，仅按每条留出正常流的预测log-likelihood与BIC罚比较，可以在真实4态世界高比例选中4态、在真实3态世界低比例误选4态；若模型选择通过，使用真正拟合的4态模型重做P24–P26的及时检出测试可恢复原门槛。

不做：真实数据、硬隔离、父子token净成本、真实休眠、状态数自动搜索超过{3,4}、oracle参数、复用P24–P28种子或拟合、用测试/漂移数据调超参、上传GitHub。若方法失败，结果照样写为失败，不改门槛。

## 2. 固定实现与数据

- 新目录 `prototype/stat-sentinel-four-hmm/`；`estimatePoissonHmm`为通用K态Poisson HMM前向后向Baum-Welch；初始λ来自拟合流合并计数的等概率经验分位数p=(i+0.5)/K，初始T对角.85、其余.15/(K-1)。无多起点、无随机重启。
- EM配置冻结：maxIter=160，tol=1e-7，patience=2，minLambda=1e-9，minTransition=1e-12。报告迭代/收敛；最终参数须有限且T行和1；未收敛本身不自动丢弃，但须如实报告。
- 每个世界独立拟合K=3与K=4。正常拟合流nFit=100；留出正常流nTest=4000；每条4320窗，k=4（有效观测率乘4，窗内为Poisson(kλ)）。
- 真4态世界：λ=[2,4,7,11]，停.95、离各.016667×4，生成器`four-rng.mjs`；新域 fit=`0xa619e4a1`, test=`0xa619e4a2`。
- 真3态世界：λ=[2,6,10]，停.95、离另两态，生成器`rate-rng.mjs`；新域 fit=`0xb72af5b1`, test=`0xb72af5b2`。
- 种子mixSeed(domain,i)；断言各自fit/test总集唯一、与已列P1–P28域种子不交。尚未冻结的stage2域在stage1通过后于证据中按下列固定值使用。
- 模型选择：每条留出流计算 `LL4-LL3`；4态当且仅当 `ΔLL > (16-9)/2 * ln(4320) = 29.2985 nats`。这是按单条4320窗流的预测/BIC比较；3态参数数9、4态16，差7。无oracle、无标签调整。报告平均/中位/极值Δ、正Δ流数、超罚流数、两模型拟合参数/耗时。

## 3. 判据与停止线（运行前）

- **Q1（真4态选中4）**：两模型有效；4000条真4态留出正常流中4态选中率 **≥95%**。通过才允许stage2；否则停止，结论为模型选择未过，不再跑检测器。
- **Q2（真3态不误选4）**：两模型有效；4000条真3态留出正常流中4态选中率 **≤1%**。失败即模型选择安全性不支持；不改罚、不改网格。
- **预算与停止线**：stage1每个世界单独运行，墙钟 **≤120s**（Node `performance.now`，含生成、两次拟合与4000流评估，不含最终证据写盘）。若超时：本轮该世界INCONCLUSIVE，保留部分结果；下一轮只能预先公告更小fit样本或更短序列，不事后放宽门槛。两个世界各自计时；总时长不等于单次预算。
- stage2仅在Q1通过（Q2也通过则模型选择双向支持）后运行；使用stage1真4态拟合的k4模型（evidence sha回读核对），不在stage2重拟合或改用真值。stage2新域 train=`0xc83b06c1`, test=`0xc83b06c2`, shift=`0xc83b06c3`；nTrain=2000,nTest=4000,nShift=1000，均k=4、4320窗、changeIndex=720、shiftDelta=3。
- **Q3（检测修复）**：固定Δ网格{8,10,14,16}、knownDelta=10（均不含真12）；目标正常误报.005由train 2000条流的CUSUM最大值定阈值、allowed=10；留出test 4000条正常流FA率 **≤1.0%**；1000条漂移流60窗内检出 **≥80%**；全部被检出者延迟中位 **≤30窗**。三项全过才判Q3 PASS；不得换阈值/Δ网格救场。
- stage2预算 **≤120s**（含读取stage1证据、train标定、test与shift评估，不含最终写盘）。超时：Q3 INCONCLUSIVE，即便点估计过也算未在预算内确认。
- 预定判定标签：Q1/Q2 PASS即“正常数据EM模型选择支持（真4高选、真3少误）”；Q1/Q2中任一FAIL则H29 REFUTED（按失败项）；仅当Q1/Q2 PASS且Q3 PASS才写“误拟3态承重失败被模型选择修复（仍在合成k4世界）”。不把P28 oracle或P29模型选择外推为五维总体成功。

## 4. 产物

- 代码：`prototype/stat-sentinel-four-hmm/{generic-em.mjs,hmm-evidence.mjs,run-model-selection.mjs,run-selected-detector.mjs,test/generic-em.test.mjs}`。
- 证据：`prototype/stat-sentinel-four-hmm/evidence/four-model-selection-{four,three}-evidence.{json,sha256}`，以及通过Q1后的`four-selected-detector-evidence.{json,sha256}`。
- 结果：`experiments/PILOT-029-RESULTS.md`；重要性复核用新fresh subagent重读原证据/重算关键数，不用fork或本结论作输入。
- **上传：否。** 工作区根LAB与项目LAB后续同步本轮记录；GitHub继续停在已核对提交 dc7e6dca…。
