# PILOT-057（预注册）：P54 在更早训练起点上的多事件稳健性复验

> 2026-12-26 冻结。P52–P55 的 50/50 切分在10条Twitter上测试期共约13个标注事件、PFE仅1个；为了扩大事件样本并检查“训练历史缩短”的影响，本轮把同一P54流程用于**前35%训练/后65%测试**（10条序列，预计18个测试事件）。数据/序列都已见，因此这是不同切分的稳健性审计，不是全新独立确认。

## 1. 数据与切分

- 10条NAB Twitter volume（AAPL/AMZN/CRM/CVS/FB/GOOG/IBM/KO/UPS/PFE），5min连续6点合成30min、中点映射weekday×halfhour。标签合并文件 `data/nab_twitter_all10_labels.json`（9条独立标签+PFE标签，源同NAB combined_windows）；训练用前floor(35%)窗、测试后65%。训练剔除历史标签窗；标签只掩码/评分。
- 元数据预检（未跑模型）：各序列 cut 923–927窗、normal 726–926窗；预计条件拟合窗需≥300。

## 2. 模型（沿用P54，不改）

- λ=.5季节收缩；`e_t=log((y_t+1)/(μ_b+1))`；AR lags[1,2,48,336]；NB2 μ_t=μ_b exp(b+Σφe)；正常训练窗口条件MLE（r格点0.5–256、b{-0.05,0,0.05}、4轮坐标上升）。
- 在线方差W=168、基准z0的q90/1.645、c∈[1,2]、rt∈[.1,1e6]、warm start最后168正常条件窗；两尾p<3e-5告警；可观测延迟。无测试阈值/参数调整。

## 3. 判据/预算

- Q1：合并测试事件召回≥75%（预计18事件，至少14/18）；
- Q2：标注窗外告警率≤1%；
- Q3：检出事件可观测延迟中位≤48个30min窗；
- Q4：10条均有效、r/μ/告警有限、每条条件拟合窗≥300、预算≤300s（10条模型需重新拟合，单条约7s；原P54 9条73.7s）。
- 全过→H57 PASS（更早起点/多事件稳健性审计）；任一失败→REFUTED；不称独立确认或总门禁。
- 结果 `experiments/PILOT-057-RESULTS.md`；脚本 `prototype/stat-sentinel-four-hmm/run-twitter-ar-early.mjs`；证据 `evidence/p57-twitter-early-evidence.json/.sha256`。
