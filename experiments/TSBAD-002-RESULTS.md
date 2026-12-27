# TSBAD-002（H59 Phase 1）：公开 NAB 计数序列上的便宜监控工作负载

> **结论（独立复核 PASS）：预注册 Q4 未过。** 7 条 TSB-AD-U 官方 eval 清单内的 NAB 计数序列、官方 IForest 便宜监控：q≤1% 告警预算时最高只检出 **7/13=53.85%** 事件；q=2% 到 **10/13=76.92%**，但产生 **116 个 alarm episode**、FB 单序列窗外误报 **2.26%**。因此不在该 monitor/数据集上启动 LLM 调查 pilot；先换 monitor/任务，或先做硬隔离与父子预算闸。**该评分使用居中窗，t 点含至 t+49 的前视值，不是因果在线监控；结论只否定此固定离线 monitor 设置。**

## 1. 预注册与范围

- 数据：TSB-AD-U zip 内 28 条 NAB 派生序列中，满足 `in TSB-AD-U-Eva.csv`、训练前缀无正标签、非负、`integer_frac≥0.9`、`max<1e6` 的 7 条；共 13 个 test 事件。
- 文件：002,006,013,017,025,026,027（见 `experiments/tsbad-002/out/nab-inventory.json` 与 `phase1.json`）。
- Monitor：官方 TSB-AD 1.5 `IForest`，`slidingWindow=100,n_estimators=200,max_features=1.0,random_state=0`；只用 filename 的 `tr_` 前缀拟合；全序列打分重放 fit-time 窗列 mean/std（H58 修复）；评估 test suffix。拟合/阈值不读 test 标签。
- 告警预算：test score 的 top-q 分位阈值（q∈{0.001,0.005,0.01,0.02}），标签只用于评估。
- 预注册 Q4：任一 q≤0.01 达到 ≥10/13 事件且窗外告警率≤1% 才进入 LLM 调查 pilot。**未达到。**

## 2. 结果

| q | 告警点 | alarm episode | 事件检出 | 窗外告警率 |
|---:|---:|---:|---:|---:|
| 0.1% | 36 | 24 | 6/13=46.15% | .0451% |
| 0.5% | 178 | 67 | 7/13=53.85% | .2429% |
| 1% | 334 | 93 | 7/13=53.85% | .4441% |
| 2% | 666 | 116 | 10/13=76.92% | .9125% |

- q≤1% 时事件检出停在 7/13；q=2% 达到 10/13，但 025 的窗外误报在 q=1% 就已超 1%（1.156%），q=2% 为 2.26%；且 116 个 episode 意味着高唤醒次数。按 P56 的一个有界 wake 调查约 21.6k tokens 粗算，116 次约 2.5M tokens；这里仍只是量级估计，不是实测。
- q=0.1% 时只有 6/13 事件、24 个 episode；q=0.5%、1% 的额外告警没有带来额外事件检出。
- 逐序列：taxi（006）在 q≤1% 只检出 1/5；FB（025）q≤1% 检出 0/2；其余 5 条多数在 q≤1% 已检出。召回瓶颈集中在两条困难序列。

## 3. 判定与下一步

1. **不在该 monitor/dataset 上继续投入 LLM 调查 pilot**：便宜监控在≤1%告警预算只到 53.85% 事件召回，已丢掉约一半事件，LLM 无法恢复没被唤醒的事件。
2. q=2% 在预注册报告网格内，但不在 Q4 门控内，只能叫“非门控探索性预算”，不改变预注册失败；若以后用 2% 预算，需新预注册并承担 116 个 episode 的唤醒成本。
3. 下一步仅两条便宜路径：(a) 换更合适的现成 monitor/时间尺度或任务定义，再预注册；(b) 先做硬隔离（读不到 canary）与父子 token 硬闸，再讨论 LLM 调查是否值得。
4. 独立复核 PASS：`verification/verify-p59-phase1-report.md`；独立重算 495 字段 0 差异；复核报告 SHA256 `adbce109…d4003c`；独立产物 `verification/verify-p59-phase1-recompute.json`（SHA256 `587c34abbfaa80de8f717544ad42bb3cc39cd40efcaddd8a32465b68c3a966b1`）。
5. 证据：`experiments/tsbad-002/out/phase1.json`（SHA256 `714f07f1a1d9096a2a80c10c99dfa2cf223dc5c41c49d37ddb7cb638d23998e1`）；脚本 `inspect_nab.py`、`phase1_monitor_workload.py`；复核报告与独立脚本见 `verification/`。边界：居中窗前视 49 点、特征 max/integer_frac 用全序列、非因果在线评分；这些不等于否定所有 IForest/数据集/LLM 调查。

## 4. H59b 有界调查封闭 pilot（4 个平衡告警包）

> **结论：不改善。** 4 个 fresh wake 调查者、1 个 fresh batch 审阅者与无 LLM 的 monitor-only 基线都是 **2/4 正确**；wake 花 **87,807 tokens**，batch 花 **25,482 tokens**（wake 的 29.02%），monitor-only 花 0。样本 n=4、平衡 2 FP/2 TP，不能外推；它只说明“每告警派生一个 fresh 调查者”在这组包上没有加值，且同质量下比 batch 贵。

- 数据/选择：026 Traffic，test 1875，标签事件 1637–1874；q=.01 的 monitor episode 中取 2 个 FP（test 290/656）与首末 2 个 TP（1720/1804）。标签只用于构造平衡集与评分，没有进入任何实际 prompt。
- 4 个 wake 都返回 DISMISS：对 FP（A/B）正确，对 TP（C/D）错误；batch 同样全 DISMISS，正确性 2/4。monitor-only 全 ESCALATE，正确性 2/4。无任一 LLM 臂超过 monitor-only。
- 审计：每会话恰好 1 条 assistant/message usage；tools=0；JSON 全合法；数字证据 wake 每包 3 条、batch 每包 2 条；5 个会话 tokens 合计 **113,289≤150,000**；审计 JSON `experiments/tsbad-002/out/pilot-audit.json` SHA256 `2d891e0c0e320a8f77510fb961b38b0fdfde22e7b5afcca4da14a90eadb5a899`。
- 独立复核：`verification/verify-p59b-report.md`（SHA256 `c04a3d3a2e27f9827fcb5973bb2edc09c6a8ab40ce1cc072fd78cc6ff5ca3c58`）——tokens、工具、解析、正确性 PASS；指出内部 `pilot-packets.json` 的顶层 selection/train_prefix 可反推标签，但未进入会话 prompt；已另存无选择元数据的 `pilot-packets-public.json`。**该内部文件不能当无标签公开包分发。**
- 边界：只测试“给定候选告警后是否值得调查”的封闭小样本，没有 always-on 同窗对照，也没有硬隔离/真实休眠；batch 更便宜不等于净收益。它不改变 H59 phase1 的 no-go 结论。

## 5. H61 官方便宜 monitor 候选比较

> **Q3 未过：无候选在 q≤1% 告警预算达到 ≥10/13 事件。** 同一 7 条公开 NAB 计数序列上，官方 Sub_IForest、Sub_PCA、KMeansAD_U 均只用训练前缀拟合、训练前缀选 window；最好为 8/13=61.54%（Sub_IForest q=.01；Sub_PCA q=.005/.01），没有候选达到预注册门。按预注册，放弃该 7 序列/该候选族的“选择性唤醒”方向，不再在这里调阈值。

| 候选 | 最佳 q≤1% 事件 | 窗外告警率 | alarm points | episodes | 最佳点精度 |
|---|---:|---:|---:|---:|---:|
| Sub_IForest | 8/13=61.54% | .465% (q=.01) | 334 | 78 | .599 |
| Sub_PCA | 8/13=61.54% | .302% (q=.01) / .087% (q=.005) | 334 / 171 | 45 / 33 | .740 / .854 |
| KMeansAD_U | 5/13=38.46% | .687% (q=.01) | 334 | 45 | .407 |

- 三者全部 7/7 序列运行成功，无错误；wall-clock 31.35s≤600s；无 LLM；窗口来自训练前缀（非官方 main 的 full-data window；这是 operational split variant）。
- Sub_PCA 的 episodes/精度相对较好，但仍只覆盖 8/13；KMeansAD_U 更弱。官方 HP 未在测试上调参。
- 证据：`experiments/tsbad-002/out/phase2.json` SHA256 `3ba73522eef969a4d3f9bf5f6143eaf942203b07fc1e022c9890cd5602169404`；脚本 `phase2_monitor_compare.py` SHA256 `67ff6fc950c202267f0ab16143bcc6e47bc96d29442c67dedd421f18a85ac2a5`；**待独立复核**。
- 独立复核：`verification/verify-p61-report.md`（SHA256 `ed2827f7692168688bc50b976594a4cb5ed7c65f2e8889ba3453db439a4aaa7e`）——Sub_IForest/Sub_PCA 数字完全复现；**KMeansAD_U 不可稳定复现**（官方 KMeans 未传 random_state：原 q=.01 5/13/45 episodes，隔离重跑 5/13/48，固定种子独立重算 6/13/46）；三种运行都未达 10/13，Q3 未过与停止结论不变。复核报告称严格复现 FAIL 仅指 KMeansAD_U。
- 结论：在这个 7 序列任务上，换官方便宜 monitor 也没有解决“低告警预算的事件召回”瓶颈；需要换任务/时间尺度/数据，或先完成硬隔离与预算闸后再重新预注册；不能继续报告“选择性唤醒值得做”。
