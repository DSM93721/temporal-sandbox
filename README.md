# 时间沙盘 · Temporal Sandbox

**终期归档（2026-12-27）｜研究已停止｜五维总门禁未通过｜无净收益结论**

> 研究问题：电脑操作型 LLM Agent 能否自行构造保真、低成本、可加速、可隔离的可执行小世界，使模型退场后世界继续演化，只在异常时唤醒父代理，并通过有界调查获得净收益？

## 终期结论

项目完成了从可执行原型、统计哨兵、委派与隔离、真实数据和公开基准，到 `gym-invmgmt` 决策世界盲测的完整证伪循环。最终在 H71 同时触发效果与成本停止条件，研究正式停止。

| 已确认的成果 | 终局证据 |
|---|---|
| **退场与加速** | 事件驱动微世界中位 **45.85×** 运行时加速；LLM 退场后世界继续推进。 |
| **有界调查可运行** | 告警包 346–348 B，fresh 子 Agent 报告 393–729 B，独立评分 3/3 正确。 |
| **同质量批处理降本** | 同批配对中 cautious batch 与独立子 Agent 同为 4/4 正确；185,500 vs 392,877 tokens，节省 **52.78%**。 |
| **LLM 块订货有局部正信号** | H64/H65 四个 canonical seeds 全部超过零 token B\*，平均约 +13.09%；H68 盲测 6/6、+10.84%；H70 盲测 6/6、+8.202%。 |
| **最终盲测给出停止证据** | H69 仅 3/6、+3.65%；H71 全新 seeds 上三臂都只有 4/6、平均 **+0.542%**，8403 单 seed **−32.415%**。H70 信号未重复。 |
| **全角色成本给出独立停止证据** | H70 全部角色观测 ≥10,055,932 tokens；H71 观测 6,764,305 > 预注册 6.1M 门（超 10.89%）。builder 单独 3.64M。 |

**最终判定：真、快、省、隔、醒没有在同一配置同时通过；整体研究目标没有成立，净收益没有建立。** 我们确认了若干局部机制与明确的可行域边界，并把这些正负结果、反例、代码、原始答案、独立验证与成本审计完整保留。

## 阅读路径

1. **[终期综合报告](FINAL-REPORT.md)** — 大目标、五维标准、完整阶段结论、H62–H71 逐轮证据、最终停止理由与保留价值。
2. **[研究资料总索引](RESEARCH-ATLAS.md)** — 按阶段定位预注册、源码、数据、结果与验证报告。
3. **[公开与脱敏说明](PUBLICATION.md)** — 发布范围、脱敏规则、哈希回读核对。
4. **[研究账本](LAB.md)** 与 **[根编排账本](LAB-root.md)** — 逐轮原始记录与可复用经验。
5. **[原始研究纲领](RESEARCH-PROPOSAL.md)** — 2026-12-26 的完整问题陈述与 P001–P057 进展说明。

## 证据地图

| 阶段 | 核心问题 | 结果入口 |
|---|---|---|
| P001–P026 | 事件驱动能否加速；统计哨兵在噪声、误设、信息率变化下能否及时检出 | [P001 原型](prototype/clock-wake/README.md)、[统计哨兵原型](prototype/stat-sentinel/README.md)、[原始进展](RESEARCH-PROPOSAL.md) |
| P027–P043 | 有界父子调查、只读/执行隔离、批量与独立调查的同质量成本 | [委派原型](prototype/delegation-child/README.md)、[只读边界](prototype/readonly-boundary/README.md) |
| P044–P057 | 真实交通/社交计数预测、误报校准与端到端预算 | [PILOT 文档](experiments/PILOT-044-real-taxi-fidelity.md)、[外部 Twitter](experiments/PILOT-052-twitter-external-validation.md)、[预算 pilot](experiments/PILOT-056-end-to-end-budget-pilot.md) |
| P058 / H58–H61 | 公开 TSB-AD 基线复现、报告缺陷、监控负载与隔离/硬预算部件 | [TSB-AD 审计](experiments/TSBAD-001-RESULTS.md)、[后续审计](experiments/TSBAD-002-RESULTS.md) |
| H62–H71 | `gym-invmgmt` 决策世界：从参数接口、块滚动订货到盲测唤醒、三臂对照与全角色成本 | [H70 独立验证](experiments/h70-invmgmt-hybrid-blind/VERIFICATION.md)、[H71 结果](experiments/h71-invmgmt-arms/RESULTS.md)、[全表](RESEARCH-ATLAS.md#h62h71-库存决策世界主线) |

## 最终停止线

- H63–H71 全部保留为归档记录，不重跑。
- 8101–8106、8201–8206、8301–8306、8401–8406 已见，不能再用作盲测。
- NAB/TSB-AD/Twitter/taxi 检测器线停止调参。
- 后续工作先解决可截停的全角色硬预算与真实决策级基线；当前结论足够明确，无需追加实验寻找有利 seed。

## 引用与复现

- 环境、脚本、预注册、答案、结果字段与文件哈希见各实验的 `PREREG.md`、`RESULTS.md`、`VERIFICATION.md`，以及[研究资料总索引](RESEARCH-ATLAS.md)。
- `gym-invmgmt` 来自 PyPI 0.2.1（MIT）；原始 wheel 与依赖保留在本地，公开仓库收录研究源码、记录与结果，不镜像第三方二进制包。
- 公开数据（NAB/TSB-AD 相关 CSV）与早期原型源码保留在本仓库既有目录；只用文本、结果与可复核记录作为归档证据。
