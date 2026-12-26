# PILOT-049（预注册）：P47 真实出租车模型对 NAB 标注异常的事件级审计

> 2026-12-26 冻结，先于把 NAB 标签与 P47 逐窗告警做重叠计算。P47 的 72 个 p<0.001 下尾候选先前只是诊断；本轮把公开 NAB 的 `nyc_taxi.csv` 标注窗口独立映射到同一测试时间轴，检验其是否对应真实标注异常。**这是已见测试后的异常审计，不是独立确认。**

## 1. 固定预测与标签

- 固定 P47 evidence（初版 SHA `9c1ae433…f283938`；独立复核后按预注册修正滚动窗口径，重跑为 **`95a95d34…c186ff`**，本审计也同步重跑；见 P47 AMENDMENT-01）：每窗 μ_t、rt、z_t，不重新拟合、不改概率模型。对每个测试窗计算两尾 NB 预测 surprisal：下尾 `P(Y≤y)` 或上尾 `P(Y≥y)` 的精确/收敛计算，取较小侧的 p；**告警若 p<0.001**。为避免数值下溢，仅在对应 |z|>1.5 的窗口计算精确尾。
- 标签来自 Numenta NAB `labels/combined_windows.json` 的 `realKnownCause/nyc_taxi.csv`（本地提取 `research-temporal-sandbox/data/nab_taxi_labels.json`，源文本 SHA256 以实际证据 `1e1fbc46…d57ab6b1` 为准；`616e…`是 SOP 缓存 hash，不是 SHA256）；测试期 2014-11-28 12:00 至 2015-01-31 23:30，窗口按时间包含边界，重叠/截断按时间戳与 `[start,end]`（含端点）判断。标签只用于评分，不进入模型。
- 事件层：测试期内每个与测试有交的 NAB 标注窗口为一个事件；只要有至少 1 个告警窗落在该窗口内，该事件算 detected；记录首个告警相对窗口起点和测试段起点的延迟。窗口层：告警窗在标注窗口内为 TP，否则 FP；报告 precision、within-window alert fraction、outside-alert rate、total alerts。

## 2. 判据/预算

- **Q1 事件召回**：测试期内所有与测试有交的标注窗口均至少有一个告警（detected=4/4 若实际为4个事件）；少一个即 FAIL。
- **Q2 误报控制**：标注窗口外的告警窗比例 ≤1.0%（尾概率阈值仍为 p<0.001；不按标签调整阈值）。
- **Q3 及时性**：每个被检出事件的首个告警相对其标注窗口起点的延迟中位数 ≤48 个 30min 窗（24h）；对测试起点截断的第一个事件，同时报告相对可用段起点的延迟。
- Q1–Q3 全过→该 P47 模型+统一 p<.001 告警规则在 NAB 测试上构成真实异常检测的正证据；任一失败→按实际报告。该结果不等于因果异常解释、不是硬隔离/唤醒/净收益；同一测试已用于 P46/P47，故只作开发后审计。
- 预算≤120s；证据 `prototype/stat-sentinel-four-hmm/evidence/p49-taxi-anomaly-audit-evidence.json/.sha256`，脚本 `audit-taxi-anomaly.mjs`；不联网、不上传。
