# 公开资料与脱敏说明

**归档日期：2026-12-27　｜　目标仓库：`DSM93721/temporal-sandbox`　｜　默认分支：`main`**

## 1. 公开范围

本次终期同步把仓库更新为**可独立阅读、可复查结论的公开档案**：

- 新增 [FINAL-REPORT.md](FINAL-REPORT.md)、[RESEARCH-ATLAS.md](RESEARCH-ATLAS.md)、[PUBLICATION.md](PUBLICATION.md)；
- 更新 [README.md](README.md) 为终期入口，原 2026-12-26 研究纲领与 P001–P057 进展保存在 [RESEARCH-PROPOSAL.md](RESEARCH-PROPOSAL.md)；
- 更新研究账本 [LAB.md](LAB.md)、新增根编排账本 [LAB-root.md](LAB-root.md)，并把 NEXT-SESSION 两份文件改为归档提示；
- 保留 [FIVE-DIM-GATE.md](FIVE-DIM-GATE.md) 与 [COST-LEDGER.md](COST-LEDGER.md) 的 2026-12-26 阶段快照原文（仅做公开路径脱敏）；它们的历史状态由终期报告与总索引统一解释；
- 新增公开阶段源码、预注册、原始答案、结果与验证：`experiments/TSBAD-002-RESULTS.md`、`experiments/tsbad-002/` 的审计脚本与阶段摘要、`experiments/h60-budget/`、`experiments/h60-isolation/` 的文本/源码/结果、`experiments/h62-invmgmt-audit/` 至 `experiments/h71-invmgmt-arms/`；
- 仓库既有 `prototype/`、`experiments/PILOT-*`、`data/`、`verification/` 等早期材料继续保留，不为终期整理删除历史文件。

## 2. 不公开内容

公开副本有明确边界：

- 不发布任何 GitHub/API 凭据、访问令牌、cookie、环境变量、私钥；
- 不发布本机用户名、绝对 home/workspace 路径、临时目录路径或机器标识；
- 不发布内部会话 ID、父会话 ID、消息事件原文或逐步私有推理记录；
- 不发布依赖环境（`.venv`、wheel 缓存、解包依赖、`__pycache__`）与第三方二进制；
- 不发布 H71 隐藏评测/审计算法之外的私有运行日志；研究所需的公开答案、结果、预注册与汇总均保留。
- 原始证据保留在本地工作区；公开副本是经过筛选与脱敏的可审查镜像。原始文件与公开副本的字节哈希不同处，以发布清单的 `public_sha256` 为准。

## 3. 自动脱敏规则

发布前在独立 staging 目录生成公开副本，对文本与结构化成本文件应用：

1. 把工作区绝对路径替换为 `<workspace>`，其余 home 路径替换为 `<home>`，用户名占位为 `<user>`；
2. 把 `sessionId`、`parentSession` 替换为 `<redacted-session>`，把会话 UUID/截断 ID 替换为 `<session-id>`；
3. 成本 JSON 保留角色、label、usage、token、assistant 数、缺失 usage、预算判定与总计；删除主机路径、session ID、父会话指针、工具事件名等内部编排元数据；
4. 所有公开文本运行仓库隐私扫描（GitHub/API token、私钥、Bearer token、本机 home 路径、邮箱）；同时对用户名 `<user>`、`session-` UUID、Windows 路径做额外断言；
5. 仅上传通过扫描的 staging 副本。Stage 清单记录每个文件的大小与公开 sha256。

## 4. 回读核对

发布脚本通过 GitHub Git Data API 在现有 `main` 的树之上创建新的 commit，不强制推送，不删除既有文件。完成后：

- 重新读取远端树，逐文件比对 `git blob sha1`；
- 匿名读取仓库与 `README.md`/`FINAL-REPORT.md` 并校验哈希；
- 在本地写入 `PUBLISH-FINAL-RESULT.json` 记录 old/new commit、文件数量、隐私扫描结果和逐文件校验表。

`FINAL-REPORT.md`、结果文档中的原始证据哈希对应本地未脱敏原件；公开副本中移除路径/会话标识后哈希按发布清单另计。
