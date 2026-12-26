# 独立复核：P58 / TSB-AD 1.5 / 冻结 P54

复核脚本均为本次新建；未改写被复核证据。复核后四个原始证据 SHA256 仍为：
`8003f3fa…c8639c`、`da541317…9d55ac`、`9ca3a674…efb4e`、`07336abb…f0347`。

| 项目 | 判定 | 独立结果 |
|---|---|---|
| A 环境 | PASS | 独立 venv 为 Python 3.12.10、TSB-AD 1.5；重新下载 `tsb_ad-1.5-py3-none-any.whl` 的 SHA256 为 `4db218b330e8daf845447a714e5367d934d41b67bba4d2310dc41225d962127f`。 |
| B 数据 | PASS | SHA `00438b9c44bef619489cbc26f8ecb5cf8e4a8e0be242c74a3f8d71b913cddfc6`；10,319 行、1,030 正标签、train=2,579（训练正标签=0）/test=7,740；事件为 5839–6044、7080–7285、8423–8628、8731–8936、9977–10182（各 206）。官方清单第 5 行含该文件；`find_length_rank(data,rank=1)=125`。 |
| C 官方全序列指标 | PASS | 从保存分数独立调用官方 `get_metrics`：IForest VUS-PR `0.34069163887628884`；Sub_PCA `0.22765786543709685`；与原 JSON 绝对差均为 0。 |
| D 严格 split 指标 | PASS | 仅训练前缀拟合后评 7,740 后缀：IForest `0.32738124918994316`；Sub_PCA `0.225516225203207`；与原 JSON 绝对差均为 0。IForest 保存的 split/fixed 分数逐元素一致。 |
| E IForest 缺陷与修复 | PASS | 独立拟合后，`decision_function` 对 raw 后缀 7,740 点仅 1 个 unique，std=`2.7755575615628914e-17`，直接评分 VUS-PR=`0.1673258597254271`。按训练窗列原始 mean/std（ddof=0）标准化后恢复 `0.32738124918994316`，与保存分数最大差 0，且与 `IForest.fit` 的 `zscore(...,axis=0,ddof=0)` 完全一致。若误用标准化后训练矩阵的 mean≈0/std≈1 再标准化 raw，得到近似常数分数 `0.1673258597254271`；故修复脚本采用 raw-window 统计是正确的。 |
| F P54 数值/冻结 | PASS | 从逐点 CSV 重算：44 告警=35TP+9FP；窗外 9/6710=`0.0013412816691505216`；5/5 事件，延迟 114/84/83/100/59，中位 84；rHat=256=网格上界。VUS-PR `0.27963922486752346`、AUC-PR `0.26025294523582587` 与保存值差 0。训练标签全 0，条件拟合窗 2,243，拟合和告警阈值均只用前缀/既有规则；测试标签与 TSB 原标签逐项一致。隔离重跑完整 Node 脚本 96.5s，除墙钟/生成时间外 JSON 完全相同，全部逐点 `mu/r/z/p/score/alert` 逐元素相同。另以 SciPy NB2 独立重算所有 p，VUS-PR 仍为 `0.27963922486752346`。 |

证据/命令：`data/external/TSB-AD-U/006_NAB_id_6_Traffic_tr_2579_1st_5839.csv`；`experiments/tsbad-001/out/*.json`、`*.npy`、`p54-taxi-test-scores.csv`；`_vendor/tsb_ad_1.5/extracted/TSB_AD/models/IForest.py:165-189,220-245`；`experiments/tsbad-001/run_split_iforest_fixed.py:48-63`、`run_p54_taxi.mjs:61-63,100-161,177-217`。复跑：`python verification/verify_p58_tsbad_recompute.py`、`python verification/verify_p58_iforest_defect.py`、`node verification/verify_p54_replay.mjs`、`python verification/verify_p58_compare_replay.py`。

## 对抗审查

1. **口径**：官方全序列 IForest `0.3407`（及同分数切后段 `0.3609`）把测试后缀用于无监督拟合，不能与 P54 的 test-only 分数直接作公平对照；公平主对照是 fit-prefix/split 的 `0.32738`。P54 在两种口径下都更低，但决策依据应写 split 值。
2. **轻微协议改写**：原 P54 仅对 `|z|>1.5` 计算尾概率；H58 为 VUS-PR 对所有点新增 dense `-log10(p)` 分数。它不改模型参数/告警阈值，但“只换数据与切分”应注明这是新增的评分层。
3. **同数据先验/选择偏差**：P54 的在线方差校准正是 P47 在同一 NAB taxi 系列上开发/验证的，H58 的后缀与 P47 已见区段重叠。该偏差方向只会**偏向 P54**；P54 仍未赢排名指标，故负面点估计不因此翻案，但 H58 不能称“独立新数据确认”。
4. **指标目标错配反例**：P54 阈值固定的业务告警点为 5/5 事件、PA-F1 `0.99565`、Event-F1 `0.88608`；split-IForest 分别为 `0.57143`、`0.57143`。因此若目标只是固定告警预算下的事件召回/延迟，P54 并非全面劣于基线；VUS-PR 只判其全点排序质量。并且只有一个系列、5 个事件、2 个基线，无置信区间，不能外推为所有自研检测器普遍无效。

**结论**：数值与缺陷复核均 PASS；支持按预注册 Q6 停止“为提升本基准 VUS-PR 继续调 P54”的决定（`0.27964 < 0.32738`），但仅限本序列/排名目标，不应外推成停止所有自研检测器或否定事件级价值。
