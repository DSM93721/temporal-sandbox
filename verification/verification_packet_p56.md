# 验证包：P56 端到端预算pilot（≤15行）
1. 待核：PFE test 1322窗/2告警；wake-1+wake-2合计43,234 tokens、0工具、4,879/4,916ms；always-on-v2有效187,111 tokens、4 read、15,738ms、看1322窗；wake=always-on的23.11%。
2. 待核：有效两臂总230,345 tokens>200,000预算；无效always-on-v1（只读0–52窗）68,456 tokens不计有效比较但作为失败成本披露。
3. 源：`research-temporal-sandbox/experiments/PILOT-056-end-to-end-budget-pilot.md`、`PILOT-056-AMENDMENT-01.md`、`PILOT-056-RESULTS.md`；`prototype/stat-sentinel-four-hmm/audit-p56-budget.mjs`；evidence `evidence/p56-budget-evidence.json`。
4. 输入：`evidence/p56-budget/PFE-ALERT-1/2.json`（≤1KB阈值包，只含当前+前12计数，无未来/标签）；`full-stream.json` 和四个 `full-stream-part-*.txt`（1322窗 [index,time,count]）；原PFE CSV/标签。
5. DSH session目录 `<home>/.dsh/sessions/<workspace-key>/`；wake-1 dir 9d1a1f96-…，wake-2 3a1c5a62-…，always-on-v2 c4994993-…，invalid a0a4bfa3-…（用firstUser关键词匹配更稳）。
6. 请独立从zstd session日志重算：assistant/message usage的totalTokens/输出/缓存/输入、tool/call数、首末事件时长；核对JSON合法性/词数/决策/看到的窗口数。
7. 核对wake两路是否只见各自包（无其他工具）、always-on-v2是否看全1322窗、无效v1是否只到53窗；核对wake-2对应PFE NAB label3、always-on suspects index 603/964/1256与标签命中。
8. 预期evidence SHA从`.sha256`读取；核对P56 evidence/hash、原件没被修改、没有隐藏标签进入wake/always-on prompt。
9. 反例边界：有效两臂超200,000预算115.17%；n偶发、always-on是事后batch不是实时逐窗，质量不等价，不能写净收益/总门禁；P56 advisory only。原预注册“一次read”已按AMENDMENT机械修订为4分片read（首个无效）。
10. 只接受文件/日志/独立复算verdict：APPROVED/REJECTED+分项/关键反例，不改文件。
