# 外部文献与开源工具扫描（P50–P52 之后）

> 2026-12-26。本轮用内置 `web_search`（DeepSeek）抽样论文摘要、基准论文/项目文档和工业实践；SOP 只作可达/缓存来源补充。以下区分“来源说了什么”和“对我们的含义”，不是系统综述或查新结论。

## 1. 基准与评价：问题可能不在模型，而在问题定义

- **Wu & Keogh, extended abstract（IEEE 2022）**指出 NAB/Yahoo/NASA/OMNI 等基准的个体样例常有四类缺陷：triviality、unrealistic anomaly density、mislabeled ground truth、run-to-failure bias。[来源](https://ieeexplore.ieee.org/document/9835419/references#references#1)
- **TSB-UAD（PVLDB 2022）**建立 13,766 条带标注单变量序列，包含旧数据集和跨域合成改造，强调“一个数据集上很好、另一个数据集上很差”的评测幻觉。[论文](https://www.vldb.org/pvldb/vol15/p1697-paparrizos.pdf#1) · [代码](https://github.com/TheDatumOrg/TSB-UAD)
- **TimeEval（PVLDB 2022）**提供可扩展的异常检测算法基准工具包和数据生成器。[论文](https://www.vldb.org/pvldb/vol15/p3678-schmidl.pdf#1) · [文档](https://timeeval.readthedocs.io/)
- 2026 年 UCR Anomaly Archive 研究强调统一管线、窗口长度敏感性、range-aware top-k 指标和运行时间；点调整等指标对无技能检测器也可能给高分。[UCR 指引](https://www.sciencedirect.com/science/article/pii/S2667305326000918?fr=RR-1&ref=cra_js_challenge#1) · [对抗性复检（2026）](https://doi.org/10.48550/arxiv.2607.11969)

**含义：** P52 的 12 个事件、9 条短序列不足以支撑稳健的“1% 误报”结论；继续在 NAB 上抠阈值容易变成 benchmark overfitting。应先把评测集、事件定义、指标和留出协议做大做稳，再谈算法。

## 2. 序贯校准与变点：从“每窗 p 值”换成时间有效的证据

- **Adaptive Conformal Inference Under Distribution Shift（Gibbs & Candès, NeurIPS 2021）**：在线调整置信水平，在任意未知分布变化下追求长期覆盖率；但这会通过扩宽区间换取覆盖。[论文](https://proceedings.neurips.cc/paper_files/paper/2021/file/0d441de75945e5acbc865406fc9a2559-Paper.pdf#1)
- 2026 年“两时间尺度自适应 conformal”工作指出单快环的 ACI 常把区间扩到必要宽度的 3–4 倍，提出快/慢两个适应环。[来源](https://zenodo.org/records/18758086#1)
- **WATCH（ICML 2025）**用加权 conformal martingales 做持续监控，提供 anytime-valid 的序贯检验，允许在线适配检验/警报标准。[论文](https://dl.acm.org/doi/10.5555/3780338.3782325#1)
- **ConformalGuard（2026）**把在线 conformal rank 变成层级 e-value，为数据质量监控提供显式误报保证；**Sequential resetting procedures and FDR（2026）**用 e-value/test supermartingale 在区间层面控制 FDR。[ConformalGuard](https://link.springer.com/chapter/10.1007/978-981-92-7738-4_3#1) · [FDR](https://arxiv.org/html/2610.09339v1#1)
- **Bayesian Online Changepoint Detection（Adams & MacKay 2007; roboBayes）**通过 hazard rate 与 run-length 后验在线识别结构变化，并支持 outlier 检测/移除。[roboBayes 文档](https://cran.r-project.org/web/packages/roboBayes/refman/roboBayes.html#1)
- **ruptures**是离线变点库，实现 PELT、BinSeg、BottomUp、Dynp 及多种参数/非参数代价函数，适合做离线诊断/人工审查和基准；不是在线告警器本身。[GitHub](https://github.com/deepcharles/ruptures#1) · [文档](https://centre-borelli.github.io/ruptures-docs/)
- **Prophet**在潜在变点网格上加稀疏先验来限制变化次数；文档明确说变点先验尺度小会欠拟合、过大容易把噪声当趋势变化。[文档](https://meta.github.io/prophet/docs/trend_changepoints.html#1)

**含义：** P50–P52 的“固定 NB 尾概率 p<3e-5”不是时间上的误报率保证；残差有强序列相关，测试期的尾概率会漂。更合理的是**状态切换/变点后验或 conformal martingale/e-process**，在训练/校准块上控制长期错误预算；ACI 能保覆盖但会损失功效，需要显式报告区间宽度/延迟权衡。

## 3. 计数建模：条件异方差和层次/聚合不能省

- **负二项 INGARCH(1,1)**及稳健 quasi-likelihood 版本专门处理过离散、自相关和异常值。[Xiong & Zhu 2019](https://www.sciencedirect.com/science/article/abs/pii/S0378375819300321#1)
- 2026 年登革热月计数在前瞻滚动起点、1–3 月视界下比较 NB-GLM、NB-INGARCH、Renewal-NB、BiLSTM-NB，报告 **INGARCH-NB 在全部视界有最好平均 log score**，并强调概率覆盖而非仅点预测。[PLOS GPH](https://journals.plos.org/globalpublichealth/article/file?id=10.1371/journal.pgph.0005404&type=printable#1)
- 离散层次时间序列的 forecast reconciliation 研究处理非负、低计数、跨时间/截面聚合一致的预测，说明聚合层级的收益/约束需要显式建模。[EJOR 2024](https://www.sciencedirect.com/science/article/abs/pii/S0377221724003801?via%3Dihub#1) · [离散预测调和](https://www.sciencedirect.com/science/article/abs/pii/S0377221724003801)

**含义：** 我们 P46/P47 只做了 NB 均值 AR+共享 r/在线方差；还没试真正让条件方差依赖历史计数的 INGARCH-NB 或层次计数状态模型。P52 的短序列缺陷也提示应使用跨 weekday/时间聚合的 shrinkage/reconciliation，而不是给稀疏 bucket 各自硬拟合。

## 4. 工业监控：双窗口确认与误报成本

- Google SRE/CloudWatch/Grafana 的多窗口多燃烧率告警：长窗看“是否在快速消耗预算”，短窗确认“问题是否仍在发生”；不是降低单窗阈值，而是改变证据汇总方式。[Grafana 说明](https://grafana.com/blog/how-to-implement-multi-window-multi-burn-rate-alerts-with-grafana-cloud/#1) · [AWS SLO 文档](https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch-ServiceLevelObjectives.html#2)
- 工业观察：“只是把阈值调低然后让 SRE Agent 吃掉误报”没有消灭成本，只是把成本转成 token/响应时间。[Sawmills 2026](https://www.sawmills.ai/blog/why-not-just-lower-the-thresholds#1)

**含义：** 我们应该预注册“短窗 2–3 个连续证据 + 长窗累积/确认”的复合规则，而不是继续拧 α；并明确每次误报消耗的 token/时延预算。我们的 P52 误报 1.485% 可能被双窗口确认压下去，但这必须在新的序列/时间段验证，不能回看同9条改阈值。

## 5. Agent 系统：零件有先例，缺的是组合与净价值

- **MAPE-K**（Monitor–Analyze–Plan–Execute + shared Knowledge）是自治系统参考模型；**MAPER（2026）**在 Analyze/Plan 环节接入 LLM 推理不可预期情况，并对输入/输出做 guardrails。[MAPE-K 综述](https://theses.hal.science/tel-02090738v1/file/these.pdf#8) · [MAPER](https://dl.acm.org/doi/10.1145/3788550.3794886#2)
- **dsh-sentinel 0.15.0**提供条件驱动唤醒：agent 注册 watch 后休眠甚至关闭会话，条件命中后恢复会话；probes/事件日志持久化，重启后仍有效。[npm](https://www.npmjs.com/package/dsh-sentinel)
- **Heart（预印本）**声称用零 token heartbeat 维持 24/7 存活；只能作线索，未核全文/同行评审。[Zenodo](https://www.zenodo.org/records/20098021/files/heart-zero-token.pdf?download=1#1)
- **Capability-Container pattern**主张 agent 不直接访问工具，所有调用经隔离容器与最小能力网关；产业方案建议 microVM/gVisor/加固容器分层，并配合资源/网络/权限/审计。[Zenodo 预印本](https://zenodo.org/records/18614503#1) · [Northflank](https://northflank.com/blog/how-to-sandbox-ai-agents#1)

**含义：** “模型退场—事件唤醒”和“沙箱隔离”不是空白；我们的区别必须落在**可执行的保真世界 + 有界反馈 + 端到端净收益**。P48 的 canary 只证明同用户 workspace-write 不是机密隔离，下一轮可直接接过 dsh-sentinel 式休眠唤醒和容器/独立账户，不必自己发明调度器。

## 6. 回到我们的五个问题

1. **大目标没变**：可执行世界能否在真/快/省/隔/醒同时成立并产生净收益。
2. **当前真正的卡点**：不是“阈值只差 0.5 个点”，而是（a）单窗尾概率不适配序列相关/漂移；（b）评测集事件太少、指标容易漂；（c）公开计数没有动作和净价值；（d）系统层只做了局部组件。
3. **文献给出的三条具体改法**：用 conformal martingale/e-value/变点后验取代逐窗 p 值；用 Two-window + 事件级/价值级评分；用 NB-INGARCH/层次计数模型改善短序列与方差动态。
4. **架构改法**：采用 MAPE-K/MAPER 分层：便宜确定性 monitor/analyzer 常驻，LLM 只在异常/未知情况进入；用 dsh-sentinel 类事件驱动休眠唤醒；工具执行走容器/独立账户与硬预算；成本要记父/子/监控/人工总账单。
5. **研究策略**：停止在同一 taxi/Twitter 测试上改阈值；先建立更大、更干净的外部 benchmark 和事件级/风险—覆盖评价，再冻结一个候选规则做一次确认。与此同时，构建一个带真实动作的最小端到端任务，才能回答“净收益”。
