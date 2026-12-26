# 独立复核：P56 端到端预算 pilot

复核者 `verify-p56-budget` 从zstd session日志独立重算并核对输入/输出，未改文件；结论 **APPROVED（仅证据记录；预算门禁FAIL；非净收益/非实时等价/非质量等价）**。

- wake-1 9d1a1f96：21,668 tokens（input 2,568/output 284/cacheRead 18,816），1 call/0 tool，4,879ms，JSON合法/ESCALATE/28 whitespace tokens；wake-2 3a1c5a62：21,566（2,442/180/18,944），1 call/0 tool，4,916ms，JSON合法/ESCALATE/31 tokens。
- always-on-v2 c4994993：187,111（33,828/2,115/151,168），5 calls/4 read，15,738ms，JSON合法/49 tokens/windows_seen1322；实际4次read覆盖331/331/331/329=1322行、索引0–1321。
- 无效v1 a0a4bfa3：68,456 tokens、3calls/2 tool、17,185ms；第一次limit=20000被拒，第二次limit=2000只得0–52窗（53/1322）→无效。
- wake合计43,234；wake/always-on-valid=23.1061%表面少用76.8939%；有效两臂230,345=200k的115.1725%（超30,345/15.17%），加v1共298,801=149.4005%；预算门禁FAIL。
- 无泄漏（证据范围内）：wake只见各自包（前12窗对应真实索引），always-on仅读四段`index|timestamp|count`，无告警id/标签字段；标签命中仅always-on index603（1个），964/1256未命中；wake-2 index603命中label3、wake-1 index266在标签外。
- 质量反例：always-on index964理由写“prev1/next37”，实际prev20/next18（37在966）；有效≠质量正确。wake与always-on任务不同，不能比较谁更准。
- 协议：一次read失败后改fresh v2+4次read是机械性事后修订；只算amended pilot。monitor的0 LLM调用/1320非告警/7501.9ms来自场景摘要非新插桩；未测父上下文/编排/人工。总门禁/净收益不成立。
