# 研究资料总索引 · Research Atlas

**归档日期：2026-12-27　｜　主线状态：已停止　｜　入口：[终期报告](FINAL-REPORT.md)**

本索引把时间沙盘研究从最初纲领到 H71 的资料按问题、阶段与证据类型整理。每个数值结论的完整预注册、原始记录、脚本、验证与边界，以对应目录中的文件为准。

## 1. 最短路阅读

| 目的 | 文件 |
|---|---|
| 一次读懂终局结论与全部关键数字 | [FINAL-REPORT.md](FINAL-REPORT.md) |
| 原始研究纲领、五维定义、M0–M5 与 P001–P057 初版进展 | [RESEARCH-PROPOSAL.md](RESEARCH-PROPOSAL.md) |
| 发散问题、红旗与早期路线 | [IDEATION.md](IDEATION.md)、[ROADMAP.md](ROADMAP.md)、[PRIOR-ART-SCAN.md](PRIOR-ART-SCAN.md) |
| 五维总门禁与证据充分性纪律 | [FIVE-DIM-GATE.md](FIVE-DIM-GATE.md) |
| 成本账本与父子口径 | [COST-LEDGER.md](COST-LEDGER.md)、§5 本索引 |
| 完整逐轮实验记录 | [LAB.md](LAB.md)（研究账本，最新 #107）、[LAB-root.md](LAB-root.md)（根编排账本，最新 #100） |
| 发布范围、脱敏与校验 | [PUBLICATION.md](PUBLICATION.md) |

## 2. 早期研究与原型（PILOT-001–057）

| 范围 | 研究内容 | 主要正结果 | 主要失败边界 / 否定 | 资料入口 |
|---|---|---|---|---|
| P001 | 确定性事件驱动队列、双时钟、异常报告 | 9 对计时中位 45.85×；等待期 0 LLM；30 日 1.1967 ms | 作者编写的微世界，非自主构造 | [原型](prototype/clock-wake/README.md)、[P001](experiments/PILOT-001-clock-wake.md) |
| P002–P006 | 独立/相关噪声下的滑窗、z、CUSUM、白化 | 正确模型白化后创新均值≈0、方差≈1；匹配噪声把误报从 62%–100% 拉回 1% | 白化成功仍不能保证漂移及时检出 | [统计哨兵](prototype/stat-sentinel/README.md)、[相关噪声](prototype/stat-sentinel-correlated/README.md)、[创新](prototype/stat-sentinel-innovation/README.md) |
| P007–P014 | 双滤波、未知 Δ、EM 参数、对称性误设与修复 | 已知 Δ 双滤波 94.9%；EM+未知Δ 94.8%；非对称修复在独立域复现 99.8% | 误设时拟合/误报崩坏；数据同源或误报贴线 | [双滤波](prototype/stat-sentinel-dual-filter/README.md)、[多备择](prototype/stat-sentinel-multi-alt/README.md)、[非对称确认](prototype/stat-sentinel-asym-confirm/README.md) |
| P015–P026 | 状态数误设、模型选择、Δ 网格、重启、误报前沿、信息剂量 | k=4 未知 Δ 86.0%；k=16 在更快世界 80.8% | 四态误拟三态时 k=4 30.9%–36.3%；k=8 仍 52.8%；已知 Δ 不是唯一瓶颈 | [三态](prototype/stat-sentinel-three-hmm/README.md)、[模型选择源码](prototype/stat-sentinel-four-hmm/run-model-selection.mjs)、[前沿源码](prototype/stat-sentinel-known-delta/run-pilot-frontier.mjs) |
| P027–P030 | 一体化唤醒闭环、6案正/歧义/静默、成本 | P027 3/3 诊断；P030 正例 2/2、歧义 2/2 inconclusive、静默 0/2 唤醒 | 同机同权限；非准确率；父成本主导 | [委派原型](prototype/delegation-child/README.md)、[P027](experiments/PILOT-027-integrated-bounded-wake-cycle.md)、[P030](experiments/PILOT-030-cost-negative-ambiguity-wake.md) |
| P031–P038 | 状态间距规则、跨世界、k=8/12/16 | 原参数世界 81.2%/82.9%/80.8%/82.7% | 换世界 64.1%–76.0%；k=12 79.0% 失败；信息率非免费 | [PILOT-031](experiments/PILOT-031-delta-prior-repair.md)、[PILOT-036](experiments/PILOT-036-k8-heterogeneous-world-generalization.md)、[PILOT-038](experiments/PILOT-038-k16-replication-k12-min-k.md) |
| P039–P043 | wake-only vs full bundle、批量成本与质量 | P042/P043 cautious batch 4/4、同质量省 52.78% | P039 wake-only 0/6；P041 快但仅 2/4；离线结论不含父/实时/硬隔离 | [P039](experiments/PILOT-039-wake-only-sufficiency-ablation.md)、[P042](experiments/PILOT-042-cautious-batch-quality.md)、[P043](experiments/PILOT-043-same-batch-paired-cost.md) |
| P004/P048 | Node 只读边界、workspace-write canary | 授权 bundle 可读，答案键/写盘/网络等被拒；外写被拒 | 同权限子 Agent 仍可读工作区外 canary | [只读原型](prototype/readonly-boundary/README.md)、[P048](experiments/PILOT-048-isolation-canary.md) |

### 真实数据与外部迁移（P044–P057）

| 编号 | 数据 / 任务 | 核心数字 | 判定 / 边界 | 结果文档 |
|---|---|---|---|---|
| P044 | NYC taxi 30min，4态 Poisson HMM | 留出 −167.12 vs 季节 Poisson −462.71 vs iid −2084.36；ACF .926 | 相对改进；绝对保真未达 | [P044](experiments/PILOT-044-RESULTS.md) |
| P045 | 同切分：336桶均值 + 负二项 | 留出 −12.0805，提升 155.037 nats/窗 | 相对 PASS；残差仍强相关 | [P045](experiments/PILOT-045-RESULTS.md) |
| P046 | 动态 NB-AR1 | −8.7278；覆盖 .8272、ACF .5570 | REFUTED | [P046](experiments/PILOT-046-RESULTS.md) |
| P047 | 季节滞后 NB + 在线方差校准 | meanLL −8.1104、覆盖 .9018、ACF .3951 | 开发后审计通过；非新数据确认 | [P047](experiments/PILOT-047-RESULTS.md) |
| P049 | NAB taxi 标注异常 | 3/4 事件、窗外 .912%、中位 36 窗 | 漏感恩节；训练含历史异常 | [P049](experiments/PILOT-049-RESULTS.md) |
| P050 | 剔除历史异常 + 稳定季节 NB | 4/4 事件、延迟 46.5，窗外 3.192% | 误报失败 | [P050](experiments/PILOT-050-RESULTS.md) |
| P051 | 冻结 P050，p<3e-5 操作阈值 | 4/4、窗外 .829%、中位 32 | 已见测试操作校准，非独立确认 | [P051](experiments/PILOT-051-RESULTS.md) |
| P052 | 9 条 Twitter 外部盲评 | 11/12 事件、窗外 1.485%、延迟中位 25 | 漏报控制失败；UPS 0/1 | [P052](experiments/PILOT-052-RESULTS.md) |
| P053 | 条件 NB-AR | 10/12、窗外 1.4217% | 误报仍失败 | [P053](experiments/PILOT-053-RESULTS.md) |
| P054 | AR + 在线方差缩放 | 10/12、窗外 .8475%、延迟 22 | 已见外部集开发后通过；precision 26.2% | [P054](experiments/PILOT-054-RESULTS.md) |
| P055 | 第10条 PFE 冻结盲评 | 1/1 事件、窗外 .0796%、延迟 34 | n=1，弱正信号 | [P055](experiments/PILOT-055-RESULTS.md) |
| P056 | PFE wake vs always-on | wake 43,234；always-on 187,111；有效合计 230,345 > 200k | 超预算、任务不等价，非净收益 | [P056](experiments/PILOT-056-end-to-end-budget-pilot.md) |
| P057 | 10 条 Twitter，前35%/后65%，18事件 | 14/18 召回、窗外 .7063%、中位 33.5 | 同批已见序列不同切分；UPS 仍漏 | [P057](experiments/PILOT-057-RESULTS.md) |

### 公开基准审计与隔离部件（P058、H58–H61）

| 轮次 | 内容 | 归档证据 |
|---|---|---|
| P058 / H58 | TSB-AD 1.5 官方 IForest/Sub_PCA 复现；`decision_function` raw 预处理缺陷；VUS-PR 全序列与修正 split | [TSBAD-001-RESULTS.md](experiments/TSBAD-001-RESULTS.md)、[tsbad-001 目录](experiments/tsbad-001) |
| H59/H59b/H61 | 公开 NAB 计数序列的 cheap monitor→告警负载；有界 LLM 调查 pilot；Sub_IForest/Sub_PCA/KMeansAD 事件覆盖对照，决定停止检测器线 | [TSBAD-002-RESULTS.md](experiments/TSBAD-002-RESULTS.md)、[tsbad-002 目录](experiments/tsbad-002) |
| H60a/H60a2/H60a3 | AppContainer 尝试；DSH ACL restricted-token 与 package-SID read-deny canary | [H60A-RESULTS.md](experiments/h60-isolation/H60A-RESULTS.md)、[run_acl_probe.mjs](experiments/h60-isolation/run_acl_probe.mjs) |
| H60b | budgetGuard telemetry 不可读时 fail-closed；超预算拒绝 subagent/workflow | [h60-budget/RESULTS.md](experiments/h60-budget/RESULTS.md) |

## H62–H71 库存决策世界主线

| 轮次 | 问题 | 结果 | 文档 |
|---|---|---|---|
| H62 | gym-invmgmt 0.2.1 能否作为便宜可执行决策世界 | Q1–Q4 PASS；MIT、CPU、确定性重放、26×10 baseline 表 | [审计](experiments/h62-invmgmt-audit/RESULTS.md)、[预注册](experiments/h62-invmgmt-audit/AUDIT.md) |
| H63 | LLM 选 6 个 base-stock 参数；告警后切参数 | Q2 FAIL：L1 1479.03、L0 1379.07 < B\* 1553.70 | [结果](experiments/h63-invmgmt-pilot/RESULTS.md)、[预注册](experiments/h63-invmgmt-pilot/PREREG.md) |
| H64 | fresh LLM 块滚动直接输出 5×11 订货；seed42 | PASS：1727.01 > 1553.70，+11.16%；成本有记录下界 277k | [结果](experiments/h64-invmgmt-block-planner/RESULTS.md)、[答案](experiments/h64-invmgmt-block-planner/answers) |
| H65 | 同协议 seeds 123/456/789 | 3/3 过线；四个 canonical seed 平均 +13.09%；908,329 tokens | [结果](experiments/h65-invmgmt-multiseed/RESULTS.md) |
| H66 | monitor 首报单次唤醒，LLM 接管 5 期 | 4/4 beat、mean +9.326%；多处早期低基数误报 | [结果](experiments/h66-invmgmt-wake/RESULTS.md) |
| H67 | 阈值+均值比 monitor，fresh canonical seeds 1011–6066 | 5/6、mean +3.99%；3 个 early alarm；5055 −8.95% | [结果](experiments/h67-invmgmt-wake-clean/RESULTS.md) |
| H68 | OLS 一步残差 z≥2 且 D≥45；盲测 8101–8106 | 6/6、mean +10.84%；8105 提前 1 期；父增量 12.213M | [结果](experiments/h68-invmgmt-wake-blind/RESULTS.md) |
| H69 | 加 1.4×前五期均值；盲测 8201–8206；fresh coordinator | 3/6、mean +3.647%；Q2 FAIL；父增量 7.293M、子树 589,026 | [结果](experiments/h69-invmgmt-wake-blind2/RESULTS.md) |
| H70 | H68事件 OR t15 watchdog；盲测 8301–8306；角色分离 | 6/6、mean +8.2019%；3event+3scheduled全s16；独立复核；全角色≥10.056M | [结果](experiments/h70-invmgmt-hybrid-blind/RESULTS.md)、[验证](experiments/h70-invmgmt-hybrid-blind/VERIFICATION.md)、[预注册](experiments/h70-invmgmt-hybrid-blind/PREREG.md) |
| H71 | scheduled-only/event-only/hybrid，共享同状态回答；盲测 8401–8406；全角色6.1M门 | 三臂同值、每臂4/6、mean +0.542% → Q2 FAIL；无early事件；全角色6.764M → C1 FAIL；停止 | [结果](experiments/h71-invmgmt-arms/RESULTS.md)、[预注册](experiments/h71-invmgmt-arms/PREREG.md) |

### H62–H71 资料组成

每个目录保留相应阶段的文本与源码：

- `PREREG.md` / `AUDIT.md`：运行前规则、seeds、判据、预算与边界；
- `blind_run.py`、`blind_finalize.py`、`*_state.py`、`validate*.py`、`hybrid_h70.py`、`h71_arms.py`：确定性计划、状态包、严格校验、重放；
- `prompts/`、`states/`、`answers/`：实际给 fresh reader 的状态与原始回复；
- `plan.json`、`results_h*.json`、`*evidence.json`：逐 seed D、z、alarm、W、B\*、合法性；
- `RESULTS.md`：结果表、判据、成本与结论；
- `VERIFICATION.md`（H70）：fresh 独立复算、日志核对、哈希、R1 流程差异；
- `tests/`、`test_*.py`、`test_results.txt`：解析、边界、共享关系、门槛反例单测；
- `cost_h70.json`、`cost_h70_all.json`、`cost_h71_all.json`：公开副本保留角色汇总与 usage，移除主机路径和 session ID。

## 3. 数据与第三方资料

- `data/nyc_taxi_NAB.csv`、`data/nab_taxi_labels.json`：NYC taxi 计数与 NAB 标注。
- `data/nab_twitter/`、`data/nab_twitter_labels.json`、`data/nab_twitter_all10_labels.json`：Twitter volumes 与标签。
- `data/nab_pfe_labels.json`、`data/nab_elb_labels.json`：PFE/ELB 标注。
- `data/external/`：TSB-AD-U 官方 split 与所选序列。
- `experiments/tsbad-001/out/` 等：官方基线复现与审计中间结果；部分大体积中间/重放数据保留在本地，公开仓库保留报告、脚本与可复核摘要。
- `gym-invmgmt 0.2.1` 和 Python/npm 依赖的上游二进制或缓存属于第三方；公开仓库保存使用方式、源码调用与研究结果，不分发本地环境或 wheel 缓存。

## 4. 主要结论对照表

| 主题 | 成立的结论 | 证伪或未达门槛的结论 |
|---|---|---|
| 时间推进 | 事件驱动、无 LLM 等待的微世界可运行并显著加速 | 通用真实过程加速与含建造摊销未达 |
| 异常检测 | 正确结构、足够信息率、校准匹配时合成检测可达高召回/低误报 | 错误状态数、相关噪声失配、真实外部域误报造成明显退化 |
| 委派 | 有界包、fresh 角色、谨慎批量可同质量降本 | 不给解释模型的 wake-only 不足；便宜硬猜质量不等价 |
| 隔离 | 只读执行边界、ACL canary、角色自有 prompt 边界成立 | 通用 Agent 机密读取硬隔离未整体通过 |
| 库存决策 | LLM 订购块相对零 token B\* 有局部利润增益；H70 6/6 独立复核 | H69/H71 盲测失败；高方差；纯事件增量无证据 |
| 成本 | 同批离线调查可省 52.78% | 全角色实验成本与净收益失败；父层下降不等于总成本下降 |

## 5. 成本证据位置

- 研究账本 [LAB.md](LAB.md) 的 `## 循环` 与 `## 经验`：逐轮成本与口径修正。
- [COST-LEDGER.md](COST-LEDGER.md)：早期父/子 token 与上下文成本。
- H64/H65：`cost-evidence.json`、`cost_h65.json`；已注明被中断的 reasoning 无 usage，下界不冒充完整成本。
- H67/H68：`cost_h67.json`、`cost_h68.json` 与账本中的父增量；H68 父增量 12,213,013。
- H69：`cost_h69.json`；父 7,293,174 + 子树 589,026 = 7,882,200。
- H70：`cost_h70.json`（coordinator+readers）与 `cost_h70_all.json`（全部标注角色）；全角色观测 ≥10,055,932。
- H71：`cost_h71_all.json`；全角色观测 6,764,305；`extract_cost_h71_all.mjs` 曾修正 coordinator 标签分类，token 总计不变。

## 6. 停止线与资料完整性

1. 研究停止在 H71；不再运行 H63–H71，不产生新的主实验结果。
2. 8101–8106、8201–8206、8301–8306、8401–8406 全部已见，不再作为盲测；所有更早 seeds 同样仅为历史记录。
3. 负结果是主结果：错误阈值、错配模型、成本超门、流程偏差与未重复的正信号都原样保留在账本和本索引。
4. 公开与本地证据的关系见 [PUBLICATION.md](PUBLICATION.md)；本地原始资料是权威证据，公开副本用于审查与复用。
