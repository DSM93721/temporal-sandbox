# 外部基准审计 01（2026-12-26）

> 目标：先判断 TSB-AD / TSB-UAD / TimeEval 是否可取得、是否包含计数型序列、是否有可本地复现的强基线；还不是论文综述或最终选型。

## 1. 可用性与许可（来源）

- **TSB-AD（NeurIPS 2024 D&B）**：官方 README 给出 `pip install TSB-AD`；数据在 TheDatum 官方 HTTPS 链接 `TSB-AD-U.zip` / `TSB-AD-M.zip`，GitHub 仓库 `TheDatumOrg/TSB-AD`，项目页有 leaderboard；预处理/curation 声称 Apache-2.0，原数据各自许可另列。[官方仓库](https://github.com/TheDatumOrg/TSB-AD) · [项目页](https://thedatumorg.github.io/TSB-AD/) · [PyPI](https://pypi.org/project/TSB-AD/)
- **TSB-UAD（VLDB 2022）**：官方仓库提供 `./data` 数据集；GitHub README 当前称 **12,686** 条带标注单变量序列（VLDB paper 摘要曾称13,766，报告/版本间有差异，引用时必须说明来源）。[仓库](https://github.com/TheDatumOrg/TSB-UAD) · [论文](https://www.vldb.org/pvldb/vol15/p1697-paparrizos.pdf)
- **TimeEval v1.2.8（PVLDB 2022）**：MIT license，PyPI/TimeEval 接口；文档称截至2022-05收集 **1,354** 个数据集，含真实/合成、单变量/多变量，原文描述为“real-valued values”与直接/间接标签。[文档](https://timeeval.readthedocs.io/) · [论文](https://www.vldb.org/pvldb/vol15/p3678-schmidl.pdf)
- **本机已下载**：`data/external/TSB-AD-U.zip`（官方 HTTPS，约69.5MB）；SHA256 `0c47020d3423723c70773736dbd800369f2b487328becbf339450d1ae5020961`。只读 zip 目录：871个成员、解压约314.3MB、无绝对路径/`..`成员、未执行其中任何代码。

## 2. 计数型覆盖（TSB-AD-U 初始检查）

- TSB-AD-U 包含 **28 条 NAB 派生序列**（`TSB-AD-U/*NAB*.csv`，有 `Data,Label` 两列）。
- 28条中多条值几乎全为整数/非负且范围像计数；已具体对上：`006_NAB_id_6_Traffic...csv` 是 NYC taxi（本工作区原始首值10844，TSB-AD文件从8127起，疑删首点）；`025_NAB_id_25_WebService...csv` 是 Twitter volume FB（本工作区从53开始，TSB-AD从64起）；`003_NAB_id_3_WebService...csv` 是 Twitter volume CVS（开头0）。因此 **至少 taxi、FB、CVS 三条在 TSB-AD-U 内有官方带标签版本**；还有多条整数型Traffic/Facility/WebService/ Synthetic待逐条分类。
- TSB-UAD/TimeEval 文档未直接声明“count subset”；需要下载后按值域/整数率/标签语义筛，不能把它们默认为计数型。

## 3. 可复现基线与指标

- TSB-AD README 列出40个检测算法（统计、神经网络、基础模型）；明确观察到**更简单/统计方法往往优于复杂网络**，官方首选指标是 **VUS-PR**，并提供 tuning/eval split文件、模型实现和评估脚本。下一步应先复现 **1–2 个轻量统计基线**（如 IForest / Sub-IForest、Sub-PCA 或 KMeansAD，优先不需GPU/大权重的），而不是继续自定义算法。
- 兼容性检查待做：本机 bundled Python 有 numpy/pandas；TSB-AD 包安装可能带 torch/其他依赖，需先查看 `PyPI` 当前 requires_dist 并在独立 venv 中安装，不直接运行未审阅的外部脚本。

## 4. 决策下一步

1. 在独立 venv 安装 TSB-AD（先查看依赖/体积）；用官方入口在 TSB-AD-U 的 NYC taxi `NAB_id_6` 上跑一个轻量基线，确认代码/数据/标签能本地跑通。
2. 用同一官方切分、VUS-PR 和事件级指标对照我们的 P54；不要把 P54 的窗口 p值指标与 VUS-PR 混比。
3. 若 P54 在官方基准上没有明确增量，停止自研检测器，转而组合现成基线；我们的自研重点回到端到端预算/隔离/唤醒/净收益。

## 5. H58 结果（2026-12-26；已完成）

- 独立 venv（Python 3.12.10）+ TSB-AD 1.5（wheel SHA256 `4db218b330e8daf845447a714e5367d934d41b67bba4d2310dc41225d962127f`）已跑通。数据 `006_NAB_id_6_Traffic_tr_2579_1st_5839.csv`：10319 行、1030 正标签、5 事件、train 2579/test 7740、官方 `find_length_rank` window=125。
- 官方 main 全序列无监督协议 VUS-PR：IForest（n_estimators=200）**0.340692**；Sub_PCA（periodicity=1,n_components=None）**0.227658**。严格 fit-prefix/test-suffix 变体：IForest **0.327381**、Sub_PCA **0.225516**；冻结 P54 **0.279639**（事件级 5/5、窗外 .1341%、中位延迟 84、rHat=256 上界）。
- 上游缺陷：TSB-AD 1.5 `IForest.decision_function` 对 raw 新数据漏了 fit-time 窗列 zscore，直接打分是常数（std≈2.78e-17，VUS-PR≈0.1673）；重放训练窗列 mean/std（ddof=0）后为 0.327381。不能使用 naive 常数分数。
- **决定：P54 在公平 split 的 VUS-PR 未超过最佳官方轻量基线 IForest（0.279639 < 0.327381）→ 停止本序列为提升 VUS-PR 继续调 P54；VUS-PR 排序用官方基线，自研重心回端到端预算/隔离/唤醒/净收益。** P54 固定告警事件级 5/5、PA-F1 0.99565 仍有价值；本结论不是独立新数据确认，也不代表五维总门禁通过。
- 完整证据、脚本与独立复核见 `experiments/TSBAD-001-RESULTS.md`、`verification/verify-p58-tsbad-report.md`；已上传 GitHub `temporal-sandbox` 提交 `838ce2c9e10abde43ec02ed7b8fcb9651ce20d0f`。TSB-AD-U.zip 未上传（按官方 URL + SHA256 引用）。
