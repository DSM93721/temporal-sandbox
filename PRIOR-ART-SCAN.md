# 先例速扫（Rapid Prior-Art Scan）

> 2026-12-26 · **M0 尚未完成**。这是两次公开检索后的约 15 分钟线索扫描，不是系统综述、查新报告或新颖性结论。以下把“来源原文说了什么”和“对我们意味着什么”分开；除标注为摘要/注册表原文外，均只作待核线索。

## 检索问题

1. 是否已有 LLM Agent 自己构造加速模拟沙盘、退场、被异常唤醒再派子 Agent 调查的工作？
2. 其中哪些零件已经是成熟技术或已有产品，不能当成我们的新发现？

检索词包括：LLM agent builds simulation sandbox accelerated time / discrete event simulation LLM generated simulator / generative agents social simulation acceleration / event-driven anomaly wake LLM agent / LLM world models counterfactual sandbox / “time acceleration” LLM agent sandbox / condition-driven wakeup sentinel 等。检索引擎返回的标题、片段与原文页只作资料；未执行全文引用审计。

## 最相关的线索

| 线索 | 来源可确认的内容 | 与时间沙盘的关系 | 它没有（据当前材料）证明的事 |
|---|---|---|---|
| **The Temporal Singularity: time-accelerated simulated civilizations and their implications** — Giacomo Spigler，arXiv:1806.08561（2018；comments 称发表于 AGI-18 proceedings） | [摘要页](https://arxiv.org/abs/1806.08561)原文讨论：在模拟环境中创建多个 AGI/社会，通过提高模拟速度来增强问题求解；最小模拟若能加速自身科技进展，可能导致外部观察者看到的“时间奇点”，并讨论可行性、风险与费米悖论。 | 直接在思想上提出“加速模拟文明”与极端时间压缩，是必须引用的概念先例。 | 摘要没有给出 LLM Agent 低成本自行造世界、退场—异常唤醒—嵌套子 Agent 的工程闭环或实证。 |
| **Agentic World Modeling for Agent Test-time Scaling without Environment Replica** — Li et al.，arXiv:2610.40927（2026-10-29） | [摘要页](https://arxiv.org/abs/2610.40927)：AWM 把下一观测预测改为多轮取证；针对假设动作，agentic simulator 通过只读接口查询真实环境，并用可执行计算构造结果观测而不改共享状态；用于共享、不可重置环境的并行轨迹探索，在三个 benchmark 上报告提升。 | 与我们最接近的是“不复制真实环境而做反事实展开”“用可执行计算构造观测”；也说明“并行探索”不是我们首创。 | 摘要是**读取真实环境作为 grounding**，不是造一个内部时间显著加速、LLM 完全退场、异常驱动的隔离世界。 |
| **Agentic discrete-event simulation for manufacturing system design: an open 3D simulator, a benchmark and an industrial case** — Pernas-Álvarez 等，arXiv:2611.10602 v2（2026-11-10） | [摘要页](https://arxiv.org/abs/2611.10602)：SimuLean 让 AI Agent 通过领域命令构造/研究离散事件模型；18 个任务中前沿 Agent 构建有效模型 93/108 次、平均约 2 分钟；另一接口基准 105/108；**残留失败全是“能构建能运行但答案错”的静默错误，只有对照参考模型才暴露**；工业案例与修正后参考模型相差约 1% 内。 | 这是目前看到的最近工作：证明“Agent 可低成本构造专用可执行模拟器”在制造 DES 上已经可行，且失败模式是静默不保真；我们的保真要求与独立参考模型对照完全必要。 | 不是通用“现实世界”沙盘，也不是 LLM 退场值守、加速与现实的任意错位、异常唤醒后多级委派。它提醒我们：**“Agent 会写模拟器”本身不能当核心新颖点。** |
| **LLM-driven discrete-event simulation: A generative AI framework for automated model generation, adaptation, and evaluation in manufacturing** — 期刊文章（ScienceDirect S0278612526000427） | 检索片段称：builder-agent 生成当前状态模拟，inspector-agent 检查代码正确性，执行前由人类操作者复核/修改；某实验需要一次人工修正。未取全文核实细节。 | 说明自动 DES 构建已有“生成—审查—人工复核”路线。 | 片段不足以判断通用性、成本、退场与时间错位；人工仍可能在环。 |
| **GASim: graph-accelerated hybrid multi-agent framework for large-scale social simulations** — ACL Anthology 线索 | 检索片段称：对核心 LLM agent 用图优化记忆取代昂贵检索，对大多数普通 agent 用图消息传递替代顺序 ABM 更新，以缓解大规模社会模拟的延迟。未取论文全文。 | 说明“混合确定性群体 + 少量 LLM + 图加速”已是降低社会模拟成本的方向。 | 片段没有显示 LLM 退场后由独立沙盘运行时推进时间、异常唤醒与嵌套现场调查。 |
| **dsh-sentinel 0.17.0** — npm registry 元数据 | [注册表包元数据](https://registry.npmjs.org/dsh-sentinel/latest)描述为 DSH 的“condition-driven agent wakeups”：对文件、进程、端口、命令、HTTP、session turn-end、webhook 的持久 watch，有订阅与触发历史。检索片段还称 agent 注册 watch 后可休眠、会话可关闭，条件发生时唤醒。 | “条件满足才唤醒、等待期不烧模型 token”在 DSH 生态已经有产品级零件；我们的异常唤醒不必从零发明。 | 它是宿主事件/条件提醒，不是加速世界、异常检测器评测或子／孙 Agent 进入沙盘的隔离架构。 |
| **pi-wake 0.2.5** — npm registry 元数据 | [注册表包元数据](https://registry.npmjs.org/pi-wake/latest)描述为 Pi coding agent 的可编程事件订阅：一次性计时器、远程容器 watch、批次屏障、完成文件条件可唤醒同一会话，支持会话内或 headless-resume daemon。检索片段称轮询与计时确定性且 model-free，触发前无 token，消息只含事实与有界日志证据。 | 更直接证明“模型退场等待、事件到达才恢复会话”的零件已有实现，尽管是否严格无 token、证据边界多强仍需读源码/实测。 | 没有模拟世界时间加速；唤醒的是同一会话，不是“父在外、子/孙进入沙盘”的信息边界实验。 |

## 其他相邻线索（只作后续追踪，不用于结论）

- **Heart: A Zero-Token Autonomous Agent Heartbeat Architecture**（Zenodo 预印本线索）：检索片段提出零 token 心跳维持 24/7 存活，定时唤醒受 token 计数硬限。属于低质量待核线索；若引用须读原文。
- **Principles as Dynamics: A Program-Governed World Simulation Prototype / 原理即动力学**（Zenodo 21622085，2026）：检索片段称 LLM 只提出候选规则，程序通过形式 IR、版本化契约与事务状态执行/裁决，声称可重放。与“LLM 提规则、程序掌动力学”强相关，但未核全文与同行评审状态，只作线索。
- **SimuHome**（ICLR 2026 线索，arXiv:2509.24282）：智能家居 LLM Agent 的时序/环境 benchmark，提醒时间推理与可操作依赖的评测已存在；与低成本加速沙盘不是同一目标。
- **openher time_jump**（Hugging Face Space 线索）：演示控制器可快进代谢引擎若干小时；属于单一应用的快进/演示功能，不是通用自主沙盘研究。

## 初步综合

1. **时间加速、DES、Agent 造制造模拟器、条件唤醒、混合社会模拟，各自都有先例。** 因此项目的新意不能写成“首次让模拟变快”或“首次让 Agent 写模拟器”。
2. 本次检索尚未见一个系统同时满足：Agent 自主构造并校准可执行世界 → LLM 真正退场 → 世界按更快内部时间运行 → 事件/异常经强制信息边界唤醒父 Agent → 新子/孙 Agent 进入调查 → 留出保真与净成本/价值同时通过。**这只是两次检索的空白信号，不是新颖性证明。**
3. 最近工作的主要风险是 **静默不保真**：模拟器能跑却答案错。未来微原型必须先做“同一语义的参考实现对照”，再做加速倍数；否则快只是更快地错。
4. “条件唤醒”的工程成熟度可能高于“自主构造可信世界”。最便宜的第一个自建实验因此是 **可执行时钟与有界唤醒骨架**，同时明确它只验证机械核心，不冒称完整技术已存在。
5. M0 仍需：系统检索式、纳入/排除、同时代近邻全文对照、逐条查“五条件”矩阵。本文件不能写成“没有先例”，只能写“本轮没找到完全重合者”。

## 本轮引用边界

- arXiv 三条均已打开摘要页核对标题、作者/首作者、摘要与日期；未审全文实验细节、未做复现。
- npm 两条仅使用 registry 元数据确认版本与包描述；检索片段仅作线索。未安装、未读源码、未实测其唤醒保证。
- 其余为检索片段级线索或未核预印本，已明确标注，不得升级为“已验证”。
