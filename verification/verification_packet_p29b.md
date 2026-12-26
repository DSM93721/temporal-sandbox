# P29B 独立复核包（只给结论声明与原始证据）

- 待核结论1：P29B按预注册固定新域train=0xd94c17d1(1500)、test=0xd94c17d2(2000)、shift=0xd94c17d4(1000)，k4/4320窗/changeIndex720；域审计对prototype .mjs的59个hex常量×12000索引得旧种子超集671,966个，与候选4,500种子交0、候选内部交0。
- 待核结论2：使用P29 stage1已拟合k4（非oracle、未重拟合；证据sha `201ae562…39feb2`）在固定Δ{8,10,14,16}/known10/目标FA .005下：train1500 allowed7、阈值12.314535402743541；留出normal2000 FA=5/2000=.25%；shift1000 all-detected1000、60窗762/1000=76.2%、全检测者中位33；120窗958、240窗997。
- 待核结论3：按预注册效果门槛（FA≤1% PASS；60窗≥80% FAIL；全检测中位≤30 FAIL）H29B REFUTED；timing.elapsedMs=117741.1299ms≤120000，属预算内否定。应与P29原156.706s/77.6%/中位33分开报告，不改P29。
- 原始证据SHA：`prototype/stat-sentinel-four-hmm/evidence/four-fresh-selected-detector-evidence.json` sha256 `a065fdaa34684a868169d7acffab55bdca0101f0a2d2e0c3b19fe074e17ad143`；旁文件核对。预注册：`experiments/PILOT-029B-fresh-domain-detector-replication.md`；代码`run-selected-detector-fresh.mjs`、`audit-fresh-domains.mjs`。
- 独立检查：SHA；从trainingMaxStats排序重算阈值/allowed/trainFA；从alerts/delaysEver重算all-detected、<60计数和中位；核验FA、timing≤120s并给裁定；独立实现/运行域审计确认0交；确认sourceModel参数逐位来自stage1证据且未oracle/未变；给PASS/FAIL/INCONCLUSIVE+反例。
