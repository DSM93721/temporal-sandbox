# P30 独立复核记录（fresh subagent verify-p30-negatives，含复核后修正）

- 初次复核：Q1 2/2、Q2 2/2、Q3 false wake 0/2、多因/诱饵/遥测重跑一致、三SHA匹配。但发现p30-score只要求≥1条证据含数字（预注册≥2），且缺边界测试；另发现rel_metrics仅父会话，不包含子会话，成本口径原稿错误。
- 第一次修正并复验：score强制至少2条含数字，新增单数字边界测试，p30测试3/3；实际报告数字锚2/3/3/2、词数62/75/80/67，重新评分一致。
- 从原始压缩session logs重算T0–T1：父11 calls/1,535,976 tokens；P29验证者10/479,382；P30四子Agent14/340,594；合计35/2,355,952；billedInput2,340,727、output15,225、cacheRead2,308,736，与修订cost evidence一致。
- 三墙钟：T0→最后报告35.6905792s；T0→T1 generatedAt59.680s；window值差59657ms。P29验证者T1后仍运行，35.691s不含其收尾。
- 最终证据SHA：manifest ebb83a51…eebb7；score 57a26050241215d302a65994c3bf4175a0c8dd2e61edee7db167ba2b44eb53b2；cost 6609c5262ea0d86caf91223071fb1c6a5aca18968d319838574b8f97bcd88c57。
- 最终复核：PASS，无阻断问题。保留case-01完成量文本“remain 12/hour”小瑕疵：实际首小时11、之后12，不影响双重偏离/inconclusive。仅n=6 smoke，无准确率/校准/净节省声明。
