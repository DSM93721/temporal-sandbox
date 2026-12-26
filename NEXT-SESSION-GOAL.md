# 下一会话交接（指向最新账本）

> 2026-12-26 最新。当前不是父子传话旁支、也不是继续私有小样本调参。**第一时间读：**
> 1. [research-temporal-sandbox/NEXT-SESSION.md](research-temporal-sandbox/NEXT-SESSION.md)
> 2. [research-temporal-sandbox/EXTERNAL-BASELINE-AUDIT-01.md](research-temporal-sandbox/EXTERNAL-BASELINE-AUDIT-01.md)
> 3. [research-temporal-sandbox/FIVE-DIM-GATE.md](research-temporal-sandbox/FIVE-DIM-GATE.md)
> 4. 根 [LAB.md](LAB.md) 与 `research-temporal-sandbox/LAB.md`
> 5. 根 [AGENTS.md](AGENTS.md)

## 大目标（未变）

验证电脑操作型 LLM Agent 能否构造**保真、低成本、可加速、可隔离的可执行小世界**，模型退场后世界继续演化，只在异常时唤醒父/子 Agent，调查只回收有界反馈并带来净收益。**五维：真、快、省、隔、醒；截至 P57 没有任何配置通过整体五维+净收益。**

## 现在停在哪里

- P50–P57 是真实计数检测线与第一份端到端预算 pilot：P54 在9条Twitter/50%切分上开发PASS（10/12、窗外.8475%、延迟中位22），P55在未参与设计的PFE上1/1、窗外.0796%（n=1极弱），P57在10条/35%训练/18事件上14检出、窗外.7063%、延迟中位33.5（同批已见，非独立确认）。
- P56：wake子会话43,234 tokens vs always-on全流187,111 tokens（表面省76.89%），但有效两臂230,345超过200k预算、任务不等价、无父/编排/人工 → 预算pilot，不是净收益。
- **H58 已完成（2026-12-26，external-first）**：独立 venv（Python 3.12.10）安装 TSB-AD 1.5；官方 TSB-AD-U 的 NAB_id_6（10319 行/1030 正/5 事件，train 2579/test 7740，window 125）。官方全序列 VUS-PR：IForest **0.340692**、Sub_PCA **0.227658**；fit-prefix/test-suffix：IForest **0.327381**、Sub_PCA **0.225516**；冻结 P54 **0.279639**（事件级 5/5、窗外 .1341%、中位延迟 84、rHat 256 上界）。**决定：停止在本序列为提升 VUS-PR 继续调 P54；VUS-PR 排序用官方 IForest 等基线；下一步回端到端预算/隔离/唤醒/净收益。** 详见 `research-temporal-sandbox/experiments/TSBAD-001-RESULTS.md` 与 `verification/verify-p58-tsbad-report.md`；独立复核 A–F PASS。
- **用户明确拒绝**再花20分钟重复私有样本/调阈值实验。任何超过5分钟的新实验先写已有最强基线、预期超越谁、会改变哪个决定；没有就不开。子智能体按不同来源/角色分工，不要做同模型同工具的重复表态。

## 上传/规则状态

- 已上线 `temporal-sandbox` main `9721eba4662fb12494c6652e103b0befbabc59eb`（P53–P57、PFE/ELB、验证包）；`dsh-superop` 0.14.0 `0f9db9199e0674a6fc1df879090b16b6a9d413f3`。
- 本地未上传：`dsh-superop` 0.15.0（含五条 external-first 纪律，preset-check 57/57）；根 `AGENTS.md`、`EXTERNAL-BASELINE-AUDIT-01.md`、TSB-AD-U.zip；H58 新增 `research-temporal-sandbox/experiments/TSBAD-001-RESULTS.md`、`experiments/tsbad-001/`、`verification/verify-p58-tsbad-report.md` 等。上传新内容前需用户明确指示。
- 网络检索规则：国际论文/文档/API 用内置 `web_search`，SOP `web:*` 只作国内/缓存/隐私/兜底；GitHub 先试国内可达路线/CDN，失败就切内置，不反复打同一URL。只从官方HTTPS下载，zip先列目录、不执行其中代码，凭据不回显。
