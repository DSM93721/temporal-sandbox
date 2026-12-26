# 下一会话交接：Temporal Sandbox

> 2026-12-26（Asia/Shanghai）。**下一步不要继续私有小样本/调阈值循环。** 用户明确要求 external-first：先用内置 `web_search` 查论文/GitHub/官方文档/leaderboard，写清已有最强基线、预期超越谁、会改变哪个决定；没有就不开超过 5 分钟的新实验。详见根 `AGENTS.md` 与 [EXTERNAL-BASELINE-AUDIT-01.md](EXTERNAL-BASELINE-AUDIT-01.md)。

> **H58 已于 2026-12-26 完成，详见 [TSBAD-001-RESULTS.md](experiments/TSBAD-001-RESULTS.md)。** 独立 venv（Python 3.12.10）安装 TSB-AD 1.5；NAB_id_6（10319 行、1030 正、5 事件、train 2579/test 7740、官方 window 125）。官方全序列无监督协议 VUS-PR：IForest **0.340692**、Sub_PCA **0.227658**；fit-prefix/test-suffix 变体：IForest **0.327381**、Sub_PCA **0.225516**；冻结 P54 **0.279639**（事件级 5/5、窗外 .1341%、中位延迟 84、rHat 256 上界）。**决定：停止在本序列为提升 VUS-PR 继续调 P54；VUS-PR 排序用官方 IForest 等基线；自研重心回端到端预算/隔离/唤醒/净收益。** 独立复核 A–F PASS（`verification/verify-p58-tsbad-report.md`）。**已上传 GitHub 2026-12-26（H58 首次提交 838ce2c…）。**

## 1. 一句话大目标

验证：**电脑操作型 LLM Agent 能否自己构造保真、低成本、可加速、可隔离的可执行小世界，随后模型退场、世界继续演化，只在异常时被唤醒，由父/子 Agent 进入调查且只回收有界反馈，并带来净收益？** 五维同时看：真、快、省、隔、醒。**截至 P57 没有任何配置通过整体五维+净收益；检测器 PASS 只是开发/弱盲评证据。** 总门禁见 [FIVE-DIM-GATE.md](FIVE-DIM-GATE.md)，详细历史在 [LAB.md](LAB.md)。

## 2. 下一会话第一步（已开始，不要重做私有调参）

1. 读 [EXTERNAL-BASELINE-AUDIT-01.md](EXTERNAL-BASELINE-AUDIT-01.md)：我已从官方 HTTPS 下载 `data/external/TSB-AD-U.zip`（69.5MB，SHA256 `0c47020d…e5020961`；871个成员、解压约314MB、无路径穿越、未执行任何包内代码）。zip 内有 28 条 NAB 派生序列；已确认 **NAB_id_6=NYC taxi、NAB_id_25=Twitter FB、NAB_id_3=Twitter CVS**（带官方 `Data,Label`）。TSB-AD 官方 README：`pip install TSB-AD`、数据链接、40个算法（统计/神经/基础模型）、官方 tuning/eval split、首选指标 **VUS-PR**；其中简单/统计方法常优于复杂模型。
2. **已于 H58 完成**：在独立 venv 安装并跑通官方 TSB-AD 1.5 的 IForest / Sub_PCA，按官方 protocol/split + VUS-PR 与 P54 对照；P54 在公平 split 口径未超过 IForest。**停止在本序列为提升 VUS-PR 继续调 P54，转用现成基线，把自研重心放回端到端唤醒/隔离/预算/净收益。** 细节见上。
3. 若发现 TSB-AD 包依赖过重，先记录 requires_dist/磁盘/墙钟并选轻量替代；不要为跑基准再堆 20 分钟私有实验。任何新实验超过 5 分钟，先写清楚“最强基线/预期超越谁/会改变哪个决定”。

## 3. 最新可交付结果（全部是局部证据）

| 编号 | 结果 | 结论 |
|---|---|---|
| P47 | 出租车季节滞后NB+在线方差：meanLL −8.110390、覆盖.901809、ACF.395084（同测试开发审计） | P45→改进；非独立确认 |
| P50 | 稳定季节基线（剔除历史异常）：4/4事件、延迟中位46.5，但窗外误报3.192% | REFUTED（误报失败） |
| P51 | P50模型+p<3e-5+可观测截断延迟：4/4、窗外.829%、中位32 | 通过但为已见测试事后操作点，非独立确认 |
| P52 | 9条Twitter外部盲评：11/12事件、延迟中位25、窗外1.485% | REFUTED（外部误报失败） |
| P53 | 条件AR（lags1/2/48/336）升级：10/12、延迟中位22、窗外1.4217% | REFUTED（误报仍>1%） |
| P54 | P53 AR + W=168基准z0在线方差（c∈[1,2]）：10/12、窗外.8475%、中位22 | 开发升级点PASS，非独立确认；UPS0/1且19告警全FP、precision26.2% |
| P55 | 未参与设计的NAB第10条Twitter PFE盲评：1/1、窗外.0796%、延迟34 | 弱正证据（n=1），非普适确认 |
| P56 | PFE 2告警预算pilot：2个wake无工具各21,668/21,566tokens，共43,234；always-on有效全流187,111tokens/4read；wake=23.11%表面省76.89% | 有效两臂230,345>200k预算、含失败v1共298,801、任务不等价、无父/编排/人工 → **pilot，超预算FAIL，非净收益** |
| P57 | 10条Twitter前35%训练/65%测试：18事件检出14=77.78%、窗外111/15715=.7063%、延迟中位33.5、条件窗331–590 | 不同切分稳健性PASS（同批已见序列，非新鲜确认） |

- 独立复核均通过：`verify-p53-p54`、`verify-p55-pfe`、`verify-p56-budget`、`verify-p57-early`；报告在 `verification/verify-*.md`。P56的复核结论是“记录层APPROVED，预算门禁FAIL”，P57是“开发稳健性APPROVED”。
- **重点边界**：P54/P57同批已见序列；P55仅1个测试事件；UPS在P54/P57仍弱；外部真实长序列少；五维总门禁未过；P48“隔”读取canary仍成功、写外面被拒，机密未隔离。

## 4. 数据与证据位置

- 出租车：`data/nyc_taxi_NAB.csv`（SHA d8fa6f7f…32856d）。
- 10条Twitter：`data/nab_twitter/Twitter_volume_*.csv`（含PFE）；9条原标签 `data/nab_twitter_labels.json`、PFE单独 `data/nab_pfe_labels.json`、10条合并 `data/nab_twitter_all10_labels.json`（原9条SHA 5caa0a16…未被破坏）。
- ELB请求计数（只作候选）：`data/nab_elb_request_count.csv`，4032点/14天/8个间隔不齐/2标签，30min后仅672窗，不足以直接跑P54的336lag（正常条件窗不足）。
- 外部基准：`data/external/TSB-AD-U.zip`（未解压、未执行）。
- P56预算pilot：`experiments/PILOT-056-RESULTS.md`、`PILOT-056-AMENDMENT-01.md`、`prototype/stat-sentinel-four-hmm/evidence/p56-budget-evidence.json`（P56证据的无用本地路径已脱敏重生成；哈希见侧车）。
- 外来先例扫描与文献笔记：`PRIOR-ART-SCAN.md`、`PRIOR-ART-UPDATE-P50-P52.md`、`EXTERNAL-BASELINE-AUDIT-01.md`。

## 5. 规则/上传状态（必须遵守）

- **External-first（用户要求，已写入根 `AGENTS.md` + `dsh-superop` 0.15.0）**：>5分钟新实验前必须写已有最强基线/预期超越谁/会改变哪个决定；先用 TSB-AD/TSB-UAD/TimeEval 等现有基准和代码，先复现1–2个强基线；子智能体按来源/角色分化，不做同模型同工具重复表态；算力用于公开基准/数据/复现，不用于20分钟私有小样本注册循环；检测器只是零件，最终看任务动作、成本、隔离、唤醒、净收益。
- **网络分流**：国际论文/官方文档/API 用内置 `web_search`；SOP `web:*` 作国内可达/缓存/隐私预检/兜底；GitHub 先试国内可达路线/CDN，失败立刻切内置，不反复打同一URL。只从官方HTTPS下载，zip先列目录（不执行代码），凭据不回显。
- **上传**：`temporal-sandbox` 已上线 H58（首次提交 `838ce2c9e10abde43ec02ed7b8fcb9651ce20d0f`；API树 542/542 验证）；根 `AGENTS.md`、`NEXT-SESSION-GOAL.md`、`EXTERNAL-BASELINE-AUDIT-01.md`、H58 结果/证据/验证包均已随该提交上传。`dsh-superop` 0.15.0 已上线（提交 `0f73da23349c35dae73185fa965f91a8706b31d4`；12/12 路径回读一致）。**唯一未上传**：TSB-AD-U.zip（69.5MB 第三方公开数据；为避免大文件/许可问题，按官方下载 URL + SHA256 `0c47020d…e5020961` 引用，可由用户另行决定）。

## 6. 用户偏好/表达

- 内部审慎、反例意识；给用户正文先肯定式说“是什么、得到什么、现在能做什么”，否定只留必要边界。
- 不要把 n=1、组件PASS、开发集同分布或预算方向性pilot写成总体可行/净收益/独立确认。
- 不要为了做基准再堆更长的私有循环；外部对照不明确时停下来查论文/仓库/issue。
