# PILOT-027：端到端有界唤醒闭环——随机三例集成试点（预注册）

> 冻结：2026-12-26，在本轮生成挑战之前。此前P1（事件驱动世界/告警包）、P2–P26（统计哨兵）、P3（单个逻辑子Agent诊断）是分开的组件；本轮只回答一个系统级小问题：**把队列世界、告警包、退场无LLM运行、fresh子Agent调查、独立评分串起来，能否在3个全新随机隐藏故障上闭合？** 这是对“醒/隔/省”的机械闭环smoke，不是整个Temporal Sandbox可行域或净成本证据。

## 1. 固定流程与角色边界

- 复用既有`prototype/delegation-child/make-challenge.mjs`：每例随机选择隐藏故障（`server_outage`/`arrival_burst`/`service_slowdown`），由合成单服务队列世界（30模拟日、事件驱动）产生内置告警与`ts.child-evidence.v0` bundle；新随机challenge id、新hidden-key。父只读生成器stdout的路径/哈希，**不读bundle.json或hidden-key.json**；不把答案/先验给子Agent。
- 3个fresh `subagent`（不是fork）各自只收到：角色、自己的bundle路径、三种故障名、输出格式/字数/证据要求、目标报告文件路径、不得读取其它文件或寻找hidden-key。各子Agent应只读自己bundle，写JSON到自己的`child-report.json`，最终回复仅`DONE <sha256>`（父在评分前不看诊断内容）。
- 3例全部写完后，才由既有独立`score.mjs`（GradeReport）读取每例key+report评分；父在评分后才看到诊断/正确性。三例子Agent可并行，总墙钟从创建start marker到第三个报告落盘，以文件mtime和PowerShell计时记录；计时还包含子Agent模型调用/工具读取时间，不只是沙盘runtime。
- 复用世界与边界模块，不改故障定义/阈值/评分器。不调用外部网络。当前子Agent同机同权限，无OS/容器硬隔离；只给受限题面/路径，不构成安全隔离，必须如实披露。

## 2. 判据

| 编号 | 主张 | 通过判据 | 失败解释 |
|---|---|---|---|
| **Q1 三例独立生成/告警包有界** | 3个新随机挑战未复用旧P3键，每个世界事件驱动产生告警，包≤512B且不显式泄漏故障名 | 3个不同challenge id/key；每例alarm非空、bundle中wake_report字节≤512；生成器未打印fault；父记录仅路径/hash | 任一不满足→INCONCLUSIVE/重建新三例，不能读旧P3答作新证据 |
| **Q2 三例结构化回报** | 三个fresh子Agent各自落盘合法报告，父评分前未见内容 | 3个report文件存在且非空；评分器3/3 schema_valid=true、required keys/no extras、confidence∈[0,1]、evidence≥2条非空且至少一条含数字、≤180 words | 任一不合法→该例失败并报告原因，不追加抽取/重试救场 |
| **Q3 三例诊断正确** | 仅凭受限bundle，三个独立子Agent都正确识别隐藏故障 | 独立score 3/3 `diagnosis_correct=true`且`overall_pass=true` | 任错→记录为错误诊断；只报告k/3，不称可靠，不重跑同例 |
| **Q4 端到端成本/边界审计** | 给出真实墙钟、父读取边界和限制 | 记录三步：生成/世界runtime、子Agent并行调查从start marker到三报告落盘墙钟、评分；记录父未读bundle/key、报告与bundle字节；如工具允许记录本轮`rel_metrics` token总量（全局含父，不能当纯子成本）；声明同机同权限/无真实休眠/无净成本对照 | 缺测量→不伪造；计时非受控实验，只报观察；不宣称净成本低或准确率统计可靠 |

探索性：三例故障分布（随机可能重复）；各子Agent墙钟/字数/置信度；原始告警时刻；与P3的上一例只作背景，不合并成正式准确率。**本轮不新增检测算法、不调HMM/k/Δ；以系统集成成熟度为先。**

## 3. 本地约定

- 新产物放 `prototype/delegation-child/evidence/challenge-<新id>/`（生成器既有目录）并在 `experiments/PILOT-027-RESULTS.md` 记录；不改旧challenge文件。报告/分数/开始时间/测量汇总保留本地。 
- 不执行GitHub上传；等这一批与P21–P26按用户“确认成熟再同步”指示后再统一同步。若子Agent失败/不能读文件或评分为0/3，如实记负面结果，不重试到通过。硬预算是3个调查子Agent、一次评分；超时先收集已有报告，不新增模型重试。
