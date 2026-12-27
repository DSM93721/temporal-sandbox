# H70 结果：事件残差 + 有界沉默 watchdog 混合唤醒（fresh seeds 8301–8306）

> 2026-12-27 Asia/Shanghai。预注册见 [PREREG.md](PREREG.md)；fresh 独立验证见 [VERIFICATION.md](VERIFICATION.md)。本结果是 gym-invmgmt 0.2.1 合成世界 n=6 pilot，仅相对零 token 默认 B\* 的局部利润差。

## 1. 冻结机制与判定

- 事件通道沿用 H68：t=8..29，前 6 期 OLS 一步预测、expanding 残差 σ 下限 3、z≥2.0 且 D_t≥45；**不加** H69 的 1.4×均值比。
- 有界沉默 watchdog：若 t≤15 无事件，则 t=15 必触发一次审计；每个 seed 恰一次唤醒，wake_start=trigger+1，LLM 只接管 5 期，其余 25 期 B\*。
- fresh coordinator 盲跑一次，6 个 fresh reader 各只读自己的 prompt；无重试、无改答案、无改规则。

| seed | B\* | W（混合） | 增益% | t=15 z（D） | first_event | trigger_kind | wake_start |
|---:|---:|---:|---:|---:|---:|---|---:|
| 8301 | 1494.60345 | 1578.51947 | +5.615 | 1.231923（76） | 21 | scheduled | 16 |
| 8302 | 1437.14038 | 1629.87698 | +13.411 | 1.981713（66） | none | scheduled | 16 |
| 8303 | 1532.41738 | 1676.02270 | +9.371 | 2.606644（64） | 15 | event | 16 |
| 8304 | 1626.61596 | 1721.67742 | +5.844 | 2.667223（82） | 15 | event | 16 |
| 8305 | 1527.45182 | 1673.50770 | +9.562 | 5.744915（68） | 15 | event | 16 |
| 8306 | 1560.11081 | 1644.48707 | +5.408 | 1.518993（65） | none | scheduled | 16 |

- **Q1 PASS**：六答案均严格解析、有限、5×11、全在 [0,3100]；逐 seed 独立重放为先 25 期 B\*、第 16–20 期共 5 期 LLM、再 9 期 B\*；无 fallback/重试。六个 reader 各只成功 read 自己的 prompt，最终答复与落盘答案逐字节一致。
- **Q2 PASS**：6/6 严格 W>B\*；平均增益 **+8.201903%**（未舍入），中位 +7.607644%。门槛为 ≥4/6 且平均 ≥+1.0%。独立重放与交付数值最大差约 2.27e-13。
- **Q3 机制审计（非纯度）**：**3 event + 3 scheduled**，全部 wake_start=16，无 t<15 早报。8301 的事件只在 t=21/25 出现，已被 watchdog 覆盖且未二次唤醒。机制有收益不能归因于“仅异常唤醒”；纯异常唤醒仍未通过/被本轮设计绕过。
- **C1 父成本 PASS（按返交快照）**：root 会话 rel_metrics 在 coordinator 返回后实测 **1,642,031 tokens**（其中重放/诊断累计，不是美元成本）<6.1M；验证者返回后 root 自身快照为 2,364,175 tokens，仍 <6.1M。最终回复之后的值会再增长；C1 判的是返交快照。

## 2. 全角色成本：父层下降不等于全流程下降

| 角色 | tokens（session log usage） | 说明 |
|---|---:|---|
| root 父（coordinator 返交） | 1,642,031 | C1 实际判据；H69 父增量 7,293,174 的 22.515% |
| H70 prereg builder | 1,643,098 | 冻结前实现/测试，24 assistant；**cost_h70.json 原名册未含** |
| H70 blind coordinator | 469,455 | 16 assistant，缺失 usage=0 |
| 6 readers 合计 | 409,384 | 每 seed 一个，各 1 read；无缺 usage |
| H70 independent verifier | 5,169,820 | 冻结后独立复算/日志审计；43 assistant |
| 全部 H70 子会话合计 | 7,691,757 | 9 个：builder+coordinator+6 readers+verifier；无重名 |
| root 父（verifier 返回后快照） | 2,364,175 | 只含 root；不能加回返交快照 |
| **全部可归属观测合计** | **10,055,932** | root post-verifier 快照 + 9 子会话；最终快照还会略增，故为观测下界 |

- 返交时仅 parent+coordinator+readers：1,642,031+878,839=**2,520,870**，相对 H69（7,293,174+589,026=7,882,200）少 68.018%。
- 但加回实现者 builder、暂不计验证者：1,642,031+1,643,098+878,839=**4,163,968**，比 H69 少 47.173%。
- 再把独立 verifier 计入：观测合计 **10,055,932**，比 H69 7,882,200 **高 27.578%**。所以“把工作外包给 fresh 低上下文会话降低全流程成本”在本轮**未成立**：主要费用转移到 builder 与 verifier；独立复核值其成本，但不能算净省或隐藏它。
- 逐角色明细与 span 见 [cost_h70.json](cost_h70.json)（原七会话）和补充的 [cost_h70_all.json](cost_h70_all.json)（全部 H70 label）。两者都是累计 usage，不是净成本；并行 reader 的 span 不可相加当墙钟。coordinator 自身 3.74 分钟，六 readers 约 1.65–3.02 分钟；builder 5.06 分钟、verifier 7.81 分钟。

## 3. 过程差异与证据边界

- 独立验证确认冻结（PREREG 最后修改 02:47:19.810Z）早于 coordinator 创建（02:47:27.958Z）与任何盲 rollout；builder 只做离线实现/测试，未读取 8301–8306 的 D/答案。但预注册 §6 写“实现/测试由 coordinator 完成”与日志不符：实际是根派出的 `H70 prereg builder` 完成。故**数值判据 Q1/Q2/C1 PASS，但“全流程严格按预注册、零偏离”FAIL（R1）**。不改冻结文字来掩饰，详见验证报告 §6。
- 仍只有默认零 token B\* 对照；无 Oracle gap、公开强基线、净收益、真实保真、硬隔离或五维通过。独立验证成本与 builder 成本使全流程成本结论转为负面，这是下一轮应先解决的设计问题：给实现/验证设更窄的读范围与明确 token 预算，并用全角色合计而非只看 root 做成本主判据。
