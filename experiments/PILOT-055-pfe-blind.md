# PILOT-055（预注册）：在未参与设计的 PFE 计数序列上盲评 P54

> 2026-12-26 冻结。PFE 是 NAB 第10条 Twitter volume；此前9条外部序列用于 P52–P54，PFE 未参与模型/阈值/规则选择。这里按同一 P54 流程做一次全新序列盲评。PFE 测试段只有1个与测试重叠的标注事件，事件召回统计很弱，重点看误报是否仍≤1%；仍不把单一小序列当普适确认。

## 1. 数据与切分

- NAB `realTweets/Twitter_volume_PFE.csv`（SOP 此时可取得；5-min连续计数15,858点、间隔全300s、无缺口）；用连续6点合成30-min计数（2,643窗），中点映射weekday×halfhour。`data/nab_pfe_labels.json` 含 PFE 4个 NAB 标注窗（前3个落在前50%训练、最后1个在测试）。
- 前 floor(50%) 训练/后50%测试；训练正常窗剔除历史NAB标注窗；标签只在掩码/评分用。

## 2. 冻结的 P54 规则（不调）

- 基线 λ=.5 收缩（same 336 buckets/hour-of-day）；`e_t=log((y_t+1)/(μ_b+1))`；AR lags[1,2,48,336]，`μ_t=μ_b exp(b+Σφe)`，NB2 r；r网格{0.5..256}、b{-0.05,0,0.05}、4轮坐标上升（同P53/P54）。
- 在线方差：W=168、q90(abs(z0))/1.645、c∈[1,2]、V0=μ+μ²/r0、Vt=c²V0、滚动输入基准z0；训练末168个正常条件窗作seed；两尾p<3e-5告警（α沿用P54）。不按测试调阈值/参数。

## 3. 判据/预算

- Q1：测试重叠的标注事件全部检出（预期1/1；明确n=1、不能作准确率）。
- Q2：标注窗外告警率≤1%。
- Q3：该事件可观测延迟≤48个30min窗（若未检出则Q3视为不成立）。
- Q4：r/μ/告警有限，条件拟合窗≥300，预算≤240s。
- Q1–Q4全过→H55 PASS（仅PFE单序列盲评）；任一失败→REFUTED。结果 `experiments/PILOT-055-RESULTS.md`；代码 `prototype/stat-sentinel-four-hmm/run-pfe-online.mjs`；证据 `evidence/p55-pfe-online-evidence.json/.sha256`。不改变五维总门禁。
