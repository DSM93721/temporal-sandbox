# PILOT-039：只读≤512B告警包能否诊断？——父子深查必要性的信息充分性消融

> 运行：2026-12-26（Asia/Shanghai） · 预注册：[PILOT-039-wake-only-sufficiency-ablation.md](PILOT-039-wake-only-sufficiency-ablation.md)  
> **判定：Q1格式 PASS（6/6）；Q2诊断 FAIL（0/6正确，6/6 inconclusive）→ H39 REFUTED（按预注册“未告知模型的新鲜Agent只读告警包能基本诊断”这一操作定义）。** 六个全新平衡三故障案例只给348/346/346/346/346/348B wake-only包，不给bundle/遥测/隐藏键；6个子Agent全部格式合法但全部弃权。**重要复核保留：六个告警包的少数聚合数其实按故障类完美分组，告警包在信息上可能“可分离但不自解释”；本结果不等于证明必须更深证据/父子层级必要，反而提示知道世界模型的父可直接映射、当前合成世界层级可能冗余。** 未上传GitHub。

## 1. 设计与盲态

- 批次`504896c1`：arrival_burst、service_slowdown、server_outage各2个，共6个全新challenge，顺序随机；用既有确定性单服务台队列世界`buildChallengeArtifacts`生成bundle与hidden key；每案另存compact `wake_report`为`wake-only.json`（≤512B）。父只读manifest，manifest不含fault/label/expected；生成器不打印标签，父在评分前不读key/bundle/wake内容。
- 6个fresh子Agent各只读自己wake-only路径（prompt明确禁读bundle/遥测/key/其它层）；候选三故障+inconclusive；严格JSON、≤180词、≥2条带数字证据；写`wake-only-report.json`，final只DONE字节；无重试/追加。
- 为信息充分性消融：若只告警包就基本够，则简单父可直接诊断、深查子Agent可能冗余；若不够则支持需要进一步取证（但这里仅测未告知模型的新鲜Agent）。

## 2. 结果

| case | 隐藏故障（评分后） | wake bytes | submitted diagnosis | 报告bytes | 词数 | 证据数/数字锚 | schema/证据/词数 | 诊断正确 |
|---|---|---|---:|---|---:|---:|---:|---|---|
| case-01 | arrival_burst | 348 | **inconclusive** | 556 | 68 | 3/2 | PASS | ✗ |
| case-02 | server_outage | 346 | **inconclusive** | 407 | 45 | 3/2 | PASS | ✗ |
| case-03 | server_outage | 346 | **inconclusive** | 432 | 50 | 3/2 | PASS | ✗ |
| case-04 | service_slowdown | 346 | **inconclusive** | 474 | 50 | 3/2 | PASS | ✗ |
| case-05 | service_slowdown | 346 | **inconclusive** | 391 | 36 | 3/3 | PASS | ✗ |
| case-06 | arrival_burst | 348 | **inconclusive** | 299 | 33 | 2/2 | PASS | ✗ |

- Q1格式/证据：**6/6** schema有效、≤180词、≥2数字锚 → PASS。Q2正确：**0/6**（全部inconclusive）→ FAIL。按预注册Q1且Q2同时≥5才PASS，故 **H39 REFUTED**。n=6是机械消融，不是准确率/校准估计。
- 证据：`prototype/delegation-child/evidence/p39-batch-504896c1/{manifest.json,p39-score.json,case-*/wake-only.json,wake-only-report.json,...}`；manifest sha `3a80f053…10cf6`；score sha `f8eebe10…9e92a`。

## 3. 成本与墙钟

- 从压缩session logs重算6个直接子会话：**23 calls / 510,320 totalTokens**（billedInput502,737、output7,583、cacheRead485,632）；各case 4/88,416、4/89,789、4/88,015、4/89,570、3/66,471、4/88,059。工具调用17次，read均只读对应wake，write仅各自报告；未见读bundle/key/其它case的明显路径。
- Manifest生成08:33:16.810Z→最后wake-only-report写盘08:33:42.9785594Z=**26.1686s**；六子会话末事件到08:33:50.359Z。
- 背景比较（非同案配对、非因果）：P30四个full-bundle子=14calls/340,594 tokens，均85,148.5；P39六wake-only子均85,053.3，量级几乎相同。**更小的告警包并没有明显减少每子token**，固定提示/工具开销可能更大；不能据此说净省，也不能说深查子Agent更贵。归因/架构结论未定。

## 4. 独立复核与关键反例

- fresh subagent：manifest/score SHA、wake字节≤512、无fault明文标签、六报告实际schema/词数/证据锚/标签/正确数全部重算一致；独立Q1 6/6、Q2 0/6、H39 REFUTED；session logs重算六子calls/tokens/时间/路径边界一致；P30/P32旧证据未改。确认“未见读bundle/key”的只是日志可见调用，不是硬隔离证明。
- **复核发现的关键反例/加强限制**：六个wake数值签名按故障类完美分组——arrival_burst=(queue37,events21385,arrivals10945,completions10440)，outage=(32,17283,8641,8640)，slowdown=(31,17281,8641,8640)。因此告警包在信息论上并非不可分；失败的是“不在prompt里给世界模型/映射的新鲜Agent能否盲诊断”这一操作假设。若父知道自己的确定性模拟器与这些签名，仅凭4个聚合数即可分类，**不需要深层子Agent**；当前合成世界反而存在告警包泄漏故障指纹的风险。
- manifest没有明文fault，但包含key_sha256；若有人读manifest并可枚举3个标签，可暴力核对key hash推测标签（复核做了该反例）。子Agent未获manifest、日志未见读取，所以本批盲态在实际调用边界成立，但“manifest不含任何可推断标签的信息”不成立，不能当安全隔离。
- 综上：H39按操作定义REFUTED；不能升级为“告警包信息论不足/必须父子深查”。更准确结论是**告警包可分离但不够自解释，且过富到可泄漏故障指纹**。下一步应做：(a) 给wake-only子Agent同一世界模型/标称值，检验是否能免深查直接诊断；(b) 从告警包删去events/arrivals/completions等泄漏计数，只留queue/threshold/sustained/时间，再测充分性；(c) 若仍不足，才比较“父已知模型直接判断”vs“分层调查”总成本/正确率。

## 5. 边界

- 仍是确定性合成队列世界、n=6、单次盲态；不是随机准确率，不是安全隔离，不是净收益。P39反例反而削弱“必须父子深查”的工程理由；在真实/随机世界需另做预注册对照。未上传GitHub。
