# PILOT-044：真实NYC出租车30分钟计数上的4态Poisson HMM保真探针

> 运行：2026-12-26（Asia/Shanghai） · 预注册：[PILOT-044-real-taxi-fidelity.md](PILOT-044-real-taxi-fidelity.md)  
> **判定：预注册相对比较判据 H44 PASS；绝对保真未建立，五维“真”门禁仍不通过。** 真实NAB `nyc_taxi.csv` 10,320个30min整数计数按时间前7224训练、末3096测试；4态恒定率Poisson HMM稳定Baum-Welch拟合53轮，λ=[3561.19,9090.37,16842.68,23114.72]。留出一步预测平均loglik：HMM **−167.1175** > 季节Poisson（336桶）**−462.7141** > iid Poisson **−2084.3642**；两差+295.5966/+1917.2466 nats/窗，Q1/Q2通过，耗时2.124s≤120。**关键限定：三者的绝对loglik都极低；HMM的−167 nats/30min意味着平均窗概率~e⁻¹⁶⁷；post-hoc独立验证的朴素NB基线可达约−10.5、Poisson oracle约−5.61。故这只是“相对基线更好”，绝非可用于真实数据的保真模型，也不改五维总门禁。**

## 1. 数据/切分

- 来源：Numenta Anomaly Benchmark `data/realKnownCause/nyc_taxi.csv`；URL `https://raw.githubusercontent.com/numenta/NAB/master/data/realKnownCause/nyc_taxi.csv`；本地`data/nyc_taxi_NAB.csv` SHA256 `d8fa6f7f0734bf5c8be12c52a94e20a82664c397d9dec4449156bd453d32856d`（265,771B，10,320行），行时间2014-07-01 00:00至2015-01-31 23:30、间隔30min、整数count。独立复核确认10319个间隔全为1800s、值8..39197。
- 前70%=7224点训练（至2014-11-28 11:30），末30%=3096点测试（自2014-11-28 12:00）；严格时序、无shuffle、不剔除异常/不选最佳seed。训练mean15359.04、variance47,177,585、overdispersed3071.65、min1431、max39197。

## 2. 模型/基线

- 4态齐次Poisson HMM：训练序列上量分量初始化的Baum-Welch，maxIter160/tol1e-7/patience2；因高计数发射概率可能下溢，改用`generic-em-stable.mjs`的稳定缩放前向/后向（每窗减跨状态最大log-emission并补回）。λ/T最终均值/T行和/finite有效，53轮收敛。fitMs约2.02s、总2.12s。
- iid Poisson基线：训练均值λ=15359.038；季节Poisson：weekday×30min（336桶）各自训练均值；336桶全部有训练观测，测试fallback0。所有基线只用训练拟合。
- 主指标：测试3096窗逐点一步预测平均loglik（nats/30min，越高越好）。

## 3. 结果

| 指标 | 数值 |
|---|---:|
| HMM拟合λ4 / 对角 / 迭代 | [3561.19,9090.37,16842.68,23114.72] / [.8706,.6480,.8824,.8743] / 53轮收敛 |
| HMM trainAvg loglik / test | −135.7684 / **−167.1175** |
| 季节Poisson test（336桶） | **−462.7141** |
| iid Poisson test | **−2084.3642** |
| HMM−季节 / HMM−iid | **+295.5966 / +1917.2466** nats/窗 |
| HMM逐窗分布 | max −5.186、median −97.06、25%分位 −219.35、min −3506.51；149/3096窗<−500 |
| Q1valid / H44相对判据 | true / true（PASS） |
| 总耗时 | 2.1236s≤120s |

- **相对结果**：HMM比两个固定均值Poisson基线好很多；但**绝对保真极差**。独立复核的post-hoc诊断（非预注册主判据）：Poisson oracle（μ=x_t）平均−5.6059；朴素负二项基线（只用均值+离散度）在留出上可达到约−10.55（iid NB）/约−9.85（季节均值NB）。这些简单基线都比HMM高156–157 nats/窗；HMM隐含lag-1 ACF .9258也低于真实.9692/.9731。结论：4态恒定率Poisson通过状态跳跃匹配了部分边际方差，但没有抓住真实时间依赖/过离散；不能拿相对PASS当“真”门禁通过。
- 证据：`prototype/stat-sentinel-four-hmm/evidence/p44-taxi-fidelity-evidence.json` sha `cf9a93b890530808b809238516d0eef0d5b78a57c8ab42b461aa111bcea075db`（含全3096逐窗三列LL、训练参数、数据SHA、计时）。
- 初版脚本decision检查不存在的fit.trainLogLik导致q1valid=false；修正为fit.totalLogLik并重跑，数值相同仅decision修正。独立复核已确认当前代码/证据一致。

## 4. 独立复核

- fresh subagent独立Python（scaled-EM+log-space前向）+ Node原脚本复跑：数据SHA/10320行/时间/整数/1800s间隔一致；训练/测试切分无泄漏；独立重拟合λ/T最大差3.3e-11/4.4e-15，trainTotalLL差2.5e-6；HMM留出meanLL −167.1175273460，与证据逐窗最大差1.4e-9；iid−2084.364158228、季节−462.714146405；336桶全有训练、fallback0；3×3096逐点数组全finite。预算2.124s（复跑2.245s）≪120s。
- 复核者指出：按预注册Q2→H44规则应记H44 PASS（仅该数据/该指标），不能说H44 FAIL；但绝对保真须写未建立，proof用oracle/NB/ACF而非仅overdispersion（HMM边际方差43.64M其实接近train47.18M）。已采用该口径。

## 5. 对五维门禁的影响

- “真”维度获得第一份**公开真实计数数据**证据：4态恒定率PoissonHMM在相对基线上有预测优势，但绝对预测概率/自相关结构不足；真实数据保真仍需负二项/时变/季节/动态状态模型。**总体“真”门禁仍不通过**，但合成数据独占的状态被打破。
- 下一步（诚实且对齐大目标）：在一个含可解释时变/离散结构的真实数据世界（NAB taxi或其他公开事件/队列日志）预先注册能捕捉日/周周期的模型与直接基线，并把“绝对loglik/校准/异常检测”作为真门禁；不要再用单一相对比较宣称保真。五维总门禁不变（[FIVE-DIM-GATE.md](FIVE-DIM-GATE.md)）。未上传GitHub。
