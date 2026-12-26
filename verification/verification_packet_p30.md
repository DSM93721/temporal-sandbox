# P30 独立复核包（最终版；只给结论声明与原始证据）

- 待核结论1：P30批次e66804f1六案，manifest只有4案alarm_present=true（case-01/03/05/06），只对这4案派fresh子Agent；case-02/04为alarm=false且无child-report，误唤醒0/2。
- 待核结论2：正例2/2（case-03 service_slowdown、case-05 arrival_burst），歧义2/2输出inconclusive（case-01/06）；schema/≤180词/各3证据条/各至少2条含数字均过；p30-score在修正“必须≥2条数字锚（不是some）”后仍overall_pass=true。仅n=6机械smoke，不是准确率/校准。
- 待核结论3（口径修正）：`rel_metrics`只计根父会话，T0 06:28:54.844Z→T1 06:29:54.524Z父会话totalTokens增量1,535,976、billedInput1,532,355、output3,621、cacheRead1,526,400、modelCalls11、toolCalls17；**不含子会话**。
- 待核直接子会话在T0–T1内：P29验证者（T0前已运行）10 calls/479,382 tokens；P30四子Agent 14 calls/340,594 tokens（99,010+72,617+97,796+71,171）；父+直接子会话可观测合计2,355,952 tokens /35 calls，billedInput2,340,727、output15,225、cacheRead2,308,736。不得称净成本/单子Agent成本/always-on基线。
- 待核墙钟：T0→最后child-report写盘06:29:30.5345792Z=35.691s；T0→T1 generatedAt=59.680s；rel_metrics window值差=59.657s；三者分开。P29验证者在最后报告时仍运行，35.691s不含其收尾。
- 原始证据与新SHA：`prototype/delegation-child/evidence/p30-batch-e66804f1/manifest.json` sha256 `ebb83a514d442bca4eed0fed00c4e203a63062dd5e29cdb0bd7590c9c94eebb7`；同目录`p30-score.json` sha256 `57a26050241215d302a65994c3bf4175a0c8dd2e61edee7db167ba2b44eb53b2`；`prototype/delegation-child/evidence/p30-cost-evidence.json` sha256 `6609c5262ea0d86caf91223071fb1c6a5aca18968d319838574b8f97bcd88c57`。
- 代码/测试：`p30-score.mjs`现要求至少2条evidence含数字并新增单数字边界测试；`node --test .../test/p30.test.mjs`应3/3。预注册：`experiments/PILOT-030-cost-negative-ambiguity-wake.md`。
- 独立检查：复核新SHA；实际报告重算数字锚条数与Q1–Q3；从压缩session logs重算四个P30子会话/P29验证者窗口token与calls、确认与cost evidence一致；独立相减父会话增量；核验三墙钟口径；跑p30测试。
