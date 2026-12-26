# P32 独立复核记录（fresh subagent verify-p32-cost）

- 5项均PASS，无FAIL；限定“本探针直接子会话口径”。
- SHA：cost evidence fbecfae2…b4feb、case02报告7e5d93ca…23bdb、case04报告5052f947…77715；预注册sha de111899…a623e2写入早于T0。
- 从压缩session logs重算：case02 4calls，raw input5286/cache89600/output1390/total96276/billed94886；case04 4calls，input5191/cache90496/output1807/total97494/billed95687；合计8/193770，billed190573、output3197、cache180096。两日志parentSession=根、origin=subagent、depth1，直接子；工具路径只对应各自case。
- P30四子重算14calls/340594；P32两子8/193770；机械合计22/534364（跨运行、非端到端always-on）。P30 score sha仍57a26050…b53b2，四child-report均未被P32改动。
- 父T0/T1 rel_metrics +1874046 tokens/+7 calls/+11 tools，等于窗内7条父assistant/message之和，确未混入子token；该窗混有P32调度/写盘和启动P31验证者，不能当纯P32父成本。最后报告mtime→T0=16.9684528s。
- 结论口径：可写“两个静默负例新增always-on直接子会话8calls/193770 totalTokens”；不可写净成本/净收益/系统节省/普遍值。case04亚阈值短峰被诊断为arrival_burst，提示never-wake可能也有未测收益。
