# PILOT-056（预注册）：PFE 上的便宜监控→告警唤醒→有界调查预算 pilot

> 2026-12-26 冻结。用 P55 的 PFE 测试期（1,322个30min窗、2个P54告警）做第一次端到端预算测量：**离线监控零LLM扫描全流，只在2个告警窗唤醒fresh无工具调查者；对照一个“事后always-on批量审阅者”读取全流。** 这是离线回放pilot，不是实际DSH休眠调度、不是实时等价、不是总门禁。

## 1. 固定输入与边界

- 数据/告警沿用 P55 证据（PFE test 1322窗；告警 PFE-ALERT-1: 2015-03-31T23:27:53Z count19,mu2.6701,z7.556,p1.77e-5；PFE-ALERT-2: 2015-04-07T23:57:53Z count27,mu3.3777,z9.597,p3.16e-7）。监控器不调用LLM、不读取未来；监控回放成本引用 P55 运行7.502s（含一次性拟合）。
- `p56-budget/PFE-ALERT-1/2.json` 各为≤1KB告警包：只有当时窗的count/μ/z/p、side、前12窗counts，无未来、无标签、无原始序列全图。
- 全流对照 agent 只得到测试期1322个窗口的 `[index, timestamp, count]`（无告警标志/无标签），被要求报最多3个最可疑窗及理由；这是**批量事后下界**，不是逐窗实时always-on。它允许且只允许用一次 `read` 工具读本地 `full-stream.json`；输出≤120词。Wake两路不调用任何工具，告警包直接inline。
- 三个fresh subagent各一份：wake-1读PFE-ALERT-1包、wake-2读PFE-ALERT-2包、always-on读全流。Wake任务：据此给出ESCALATE/DISMISS/NEED_MORE和理由（不要求猜隐藏标签；需要报至少2个数字事实）。Always-on任务：报最可疑窗口+理由。

## 2. 记录/判据/预算

- 从DSH session日志（zstd）独立重算每个fresh子会话的token（input/output/cache/billed）与时长；父/本会话token另列不当净成本。记录子工具调用数（wake应为0、always-on应仅1次read）、词数/JSON合法、是否触及标签/未来（包本身无）。
- 主测量：每路（wake-1、wake-2、always-on）的tokens、墙钟、输出；2个告警唤醒总token vs 1个always-on全流tokens；1320个非告警窗的LLM唤醒次数应为0。
- 质量只作描述：wake-2对应NAB标注窗（label3）是否ESCALATE；wake-1（标签外高尖峰）决策如实记录，不因未标注而强行判“错”；always-on报告的窗是否与P54告警/标注窗重叠。
- 实验总预算≤200,000 tokens子会话（按totalTokens），目标墙钟≤5min；每个子无工具、输出≤120词。不允许重试/换prompt救结果；若超预算照实记over-budget。Q1=流程/边界合规（3个fresh、wake只见各自包、0工具、词数/证据）；Q2=预算比较（wake两路总tokens<always-on一路？）；Q3=质量/边界描述。Q2失败不妨碍Q1合规；不能从n=2/PFE单流外推净收益。
- 结果 `experiments/PILOT-056-RESULTS.md`；审计 `prototype/stat-sentinel-four-hmm/audit-p56-budget.mjs`、`evidence/p56-budget/*`、`p56-budget-evidence.json`。不改变五维总门禁。
