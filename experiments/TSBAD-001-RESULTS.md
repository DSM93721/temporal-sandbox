# TSBAD-001（H58）：TSB-AD 官方轻量基线 vs P54（NYC taxi）

> 判定：**官方 TSB-AD 1.5 在独立 venv 中跑通。按 VUS-PR 排名口径，冻结 P54（0.279639）没有超过最佳官方轻量基线 IForest（split 0.327381；官方全序列 0.340692），无明确增量。决定：停止在本序列上为提升 VUS-PR 继续调 P54 阈值/参数，检测器的 VUS-PR 排序组件改用官方 IForest 等现成基线，自研重心放回端到端预算、隔离、唤醒与净收益。** P54 的固定告警点在事件级仍有价值（5/5、PA-F1 0.99565），未被本结果否定。这是单一序列/单一基线族审计，不代表五维总门禁或系统净收益通过。

## 1. 数据与官方切分

- 文件：`data/external/TSB-AD-U/006_NAB_id_6_Traffic_tr_2579_1st_5839.csv`；在官方 `TSB-AD-U-Eva.csv` 中。SHA256 `00438b9c44bef619489cbc26f8ecb5cf8e4a8e0be242c74a3f8d71b913cddfc6`。
- 10319 行；1030 个正标签；5 个事件：5839–6044、7080–7285、8423–8628、8731–8936、9977–10182（每个 206 点）。官方文件名 `tr_2579` → train 前缀 2579、test 7740；train 前缀标签全为 0。
- 官方 `find_length_rank(data, rank=1)` = **125**（用于 VUS-PR/Sub_PCA sliding window）。
- 源数据由官方 `TSB-AD-U.zip`（SHA256 `0c47020d3423723c70773736dbd800369f2b487328becbf339450d1ae5020961`）提取；时间戳与原始 NAB taxi 对齐（TSB 数据删除首点 10844）。

## 2. 官方基线（全序列无监督协议）

官方 `main.py` 对无监督模型在**全序列**上拟合，再对全序列 labels 计算 `get_metrics`。用的是 `Optimal_Uni_algo_HP_dict` 的官方 HP，不调参。

| 方法 | 官方 HP | VUS-PR | AUC-PR | 耗时 |
|---|---|---:|---:|---:|
| IForest | `n_estimators=200` | **0.340692** | 0.348146 | 15.19 s |
| Sub_PCA | `periodicity=1, n_components=None` | **0.227658** | 0.315312 | 0.65 s |

- 以上完整指标保存在 `experiments/tsbad-001/out/tsbad-baselines.json`（SHA256 `8003f3fa00f3a8d1e5527f724c91bc0eef7359bc61afa6b524958dc484c8639c`），包含 `VUS-ROC`、`Standard-F1`、`PA-F1`、`Event-based-F1` 等全部 `get_metrics` 字段。
- 官方 main 路径的运行/CPU 总耗时约 113–124 s，≤1800 s 预算。

## 3. 严格官方 split 变体（与 P54 同口径）

因为 P54 只在前缀上拟合、只在后半段评估，另记录一个“只用 train 2579 拟合、在 test 7740 上评估”的变体。这不是上游 leaderboard 的全序列无监督协议，不能混写。

| 方法 | 拟合 | 评估 | VUS-PR | AUC-PR |
|---|---|---|---:|---:|
| IForest（官方类 + 重放 fit-time 窗 zscore） | 前 2579 | 后 7740 | **0.327381** | 0.370015 |
| Sub_PCA（官方类） | 前 2579 | 后 7740 | **0.225516** | 0.316063 |
| P54（冻结） | 前 2579 | 后 7740 | **0.279639** | 0.260253 |

- P54 只比 Sub_PCA 高约 0.054，但**低于最佳官方轻量基线 IForest 的 0.327381**（约 −0.04774）。官方全序列 IForest 0.340692 也高于 P54 的 0.279639（不等同口径，仅作参考）。
- 官方无监督方法的一次性窗口特征不是因果的，P54 是因果在线规则；这是“同 split 的基准对照”，不是在线延迟/因果性等价比较，但 P54 连这个非因果基线也没有超过。

### 上游缺陷（必须记录）

`TSB_AD.models.IForest.IForest.decision_function(raw data)` 在 TSB-AD 1.5 中漏掉 `fit()` 内部的窗列 z-score。直接对原始新数据调用会得到**常数分数**（std `2.7755575615628914E-17`，unique=1），若误用会得到无意义的 VUS-PR≈0.1673。我们用训练窗列 mean/std（ddof=0）重放拟合时预处理，得到 0.327381；`tsbad-baselines.json` 保存了 `upstream_decision_function_diagnostic` 和该修复路径。官方全序列路径用 `decision_scores_`，不受此缺陷影响。

## 4. 冻结 P54 在 NAB_id_6 上的表现

- 输入序列与切分之外，**VUS-PR 评分层新增 dense 评分**：原 P54 只在 |z|>1.5 时计算尾概率；本审计对所有 test 点计算 one-sided NB2 尾概率并取 −log10(p) 供 VUS-PR 排序。模型参数与告警阈值不变；这是新增评分层（很可能有利于 P54），不能写成“只换数据与切分”。其余设置：采用 30-min taxi 行，lags `[1,2,48,336]`、C=1、λ=.5、floor=.05、rGrid `[.5,…,256]`、bGrid `[-.05,0,.05]`、W=168、z90=1.645、scale∈[1,2]、r_t∈[.1,1e6]、告警 p<3e-5 且 |z|>1.5；所有 P54 模型常数不变。
- 结果：44 个告警 = 35 TP + 9 FP；精确率 79.55%；**5/5 事件**；标注窗外告警 **9/6710=0.1341%**；逐事件延迟 114/84/83/100/59 窗，中位 **84 窗**（42h）；rHat=**256**（正好顶到网格上界），拟合窗 2243，scale 均值 1.185。
- VUS-PR=0.279639，AUC-PR=0.260253（只算 test 7740；官方 `get_metrics`，window=125）。
- 证据：`experiments/tsbad-001/out/p54-taxi.json` SHA256 `da541317cb701d8c0552b40540a950ddc6dd4b9dafac1637d18c0ac7819d55ac`；`p54-taxi-official-metrics.json` SHA256 `07336abb7ed3feccfc1ac339c998aa10762ee5224db47c35e77f77f889ff0347`；逐点 scores（7740 行）SHA256 `9ca3a674c3299cc78b67f11cef51ed6a936f4d668bf066e1847d7824dc1efb4e`。
- 运行时间：P54 84.75 s（≤1800 s）；期间只读过去观测，训练标签全 0，未用测试标签拟合/选参。rHat 顶到上界说明 rGrid 对 taxi 计数尺度可能不够，不能把它当作已调优的跨域模型。
- 同一数据先验：P54 的在线方差校准由 P47 在同一 NAB taxi 上开发/验证；本审计后缀与其已见区段重叠，所以不是独立新数据确认（该偏差方向偏向 P54）。

## 5. 环境与可复现

- 独立 venv：`research-temporal-sandbox/.venv-tsbad312`；Python 3.12.10（NuGet 官方 Python 包，与系统 3.13 隔离）；`TSB_AD==1.5` 官方 wheel SHA256 `4db218b330e8daf845447a714e5367d934d41b67bba4d2310dc41225d962127f`（Tsinghua PyPI mirror 与官方哈希一致）。
- 核心依赖：numpy 1.26.4、pandas 2.2.3、scipy 1.14.1、scikit-learn 1.5.2、statsmodels 0.14.4、torch 2.6.0（CPU）、joblib 1.4.2、hurst 0.0.5；完整 freeze 见 `_vendor/tsbad-pip-freeze.txt` SHA256 `77e7018f70a1fc2def221c4e048bda98aecb130d61e30d559c2a11e0d413607e`。没有安装全部 40 个模型所需的 transformers/tslearn/stumpy 等重依赖，也没有 GPU；所选 IForest/Sub_PCA 路径均可导入并运行。
- 脚本：`experiments/tsbad-001/run_official_baselines.py`、`run_p54_taxi.mjs`、`eval_p54_metrics.py`；复现命令（工作区根目录）：
  - `.venv-tsbad312\Scripts\python.exe research-temporal-sandbox\experiments\tsbad-001\run_official_baselines.py`
  - `node research-temporal-sandbox\experiments\tsbad-001\run_p54_taxi.mjs`
  - `.venv-tsbad312\Scripts\python.exe research-temporal-sandbox\experiments\tsbad-001\eval_p54_metrics.py`

## 6. 决策与边界

1. **停止在本序列上为提升 VUS-PR 继续调 P54 阈值/参数**；不再继续私有小样本阈值循环。检测器 VUS-PR 排序组件优先使用官方 IForest 等现成基线；P54 的固定告警事件级表现保留为候选，需在端到端预算/延迟目标下比较。
2. 检测器只是组件；用官方基线或组合基线重跑端到端预算、隔离、唤醒与净收益实验，不把“局部检测器 PASS”当五维通过。
3. 本结论只覆盖 TSB-AD-U 的 NAB_id_6 单序列/5 事件/两个基线，无置信区间；P54 的 5/5 事件、PA-F1 0.99565、Event-F1 0.88608 优于 split-IForest 的 0.57143，但延迟中位 84 窗、rHat 上界、VUS-PR 不占优。不能外推为所有自研检测器普遍无效，也不能把事件级优势当作 VUS-PR 优势。

## 7. 独立复核

- `verification/verify-p58-tsbad-report.md`：A–F 全部 PASS；独立重算 C–F 数值差 0；IForest naive 常数缺陷与 zscore 修复复现；隔离重跑 P54（96.5 s）逐点 `mu/r/z/p/score/alert` 全部逐元素一致；用 SciPy 独立重算 NB2 p 后 VUS-PR 不变。支持按预注册 Q6 停止“为提升本基准 VUS-PR 继续调 P54”，但注明上述 dense 评分、同一 taxi 先验、事件级指标错配三个边界。
- 复核脚本：`verification/verify_p58_tsbad_recompute.py`、`verify_p58_iforest_defect.py`、`verify_p54_replay.mjs`、`verify_p58_compare_replay.py`。
