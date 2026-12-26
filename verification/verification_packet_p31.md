# P31 独立复核包（只给结论声明与原始证据）

- 待核结论1（Stage0探索、非确认）：`evidence/delta-curve-probe.json` sha `f9441fb9a395dce999cfeadb264d61eb5af51618451ad8b9519fe712dcc058c9`，用P29B冻结拟合4态在复用的200正常+200漂移流上扫单Δ[4..20]；Δ=11后变点平均ell .24173最高、Δ=12 .22151第三，旧混合阈值下60窗Δ12为151/200=.755；耗时24.043s≤60。仅排序，非确认。
- 待核结论2（确认）：`evidence/single-state-gap-detector-evidence.json` sha `84bafa5ba20ae3094f19dd8b3782c02ae5860522ae385081eb1339428a712a1d`；从P29 stage1拟合λ的相邻差[8.0037040040,12.0074905475,16.0217770460]取中位Δ*=12.007490547457477，为唯一H1；模型未oracle/未重拟合。
- 待核结论3：新域train=0xe15d28e1×1500/test=0xe15d28e4×2000/shift=0xe15d28e5×1000，k4/4320窗/changeIndex720；域审计旧超集707,966，候选4500与超集0交/内部0。train阈值12.028716831482168、allowed7、trainFA7；留出normal FA10/2000=.005；shift1000全检出、60窗812/1000=.812、全检出中位30、120/240=975/1000与1000/1000；总elapsed 49160.9364ms≤120s。三项效果门槛全PASS。
- 按预注册，若复核一致：H31B PASS，可写“拟合状态相邻间距中位数的单Δ先验+独立标定修复P29B的60窗及时性（合成k4）”，不能抹去P29B/固定宽网格失败或外推五维总成功。
- 来源：预注册`experiments/PILOT-031B-state-gap-single-alt-confirm.md`、`PILOT-031-delta-prior-repair.md`；代码`run-delta-curve-probe.mjs`、`run-single-gap-detector.mjs`、`audit-fresh-domains.mjs`。
- 独立检查：SHA；从stage1拟合λ重算gaps/中位Δ*；从trainingMaxStats排序重算阈值/allowed/trainFA；从alerts/delaysEver重算FA/60窗/全中位/120/240；核验elapsed≤120；独立域审计0交/内部0；完整内存重跑确认逐位一致；给逐项PASS/FAIL/INCONCLUSIVE+反例。
