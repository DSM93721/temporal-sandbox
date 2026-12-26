# PILOT-029B（预注册）：干净域、预算内的所选4态模型及时检出复核

> 预注册时间：2026-12-26（Asia/Shanghai），在看到P29B新域任何计数结果前冻结。起因：P29 stage1 Q1/Q2通过，但stage2（a）156.706s>120s，（b）60窗77.6%、全检出中位33未过原门槛，（c）独立复核发现2枚种子复用旧P5 test域。P29保持原判INCONCLUSIVE；本实验是明确标注的事后复核/复现，不改P29结论、不放宽效果门槛。

## 1. 假设与范围

**H29B**：用P29已经拟合、非oracle的k4模型（stage1真4态拟合，λ≈[7.990,15.994,28.001,44.023]）在经全旧域宽超集审计的新正常流上，把正常test从4000缩到2000、train从2000缩到1500以落进120s预算后，能复现“FAR≤1%、60窗<80%/中位>30”的边界；若点估计仍不过，结论为“正确拟合4态模型显著改善但仍未修复原80%/30及时门槛”，不是成功修复。若通过，则只说明较小样本/域下点估计过，不抹去P29超时与种子污染。

不做：调Δ网格/阈值/模型参数、重拟合4态增加新信息、放宽80%/30/1%门槛、改用oracle、复用P29 stage2任何种子、上传GitHub。仍是合成k4 Poisson世界。

## 2. 固定配置

- 使用P29 stage1 `four-model-selection-four-evidence.json` sha256 `201ae562…39feb2` 的`fits.k4`参数，stage2只读不复拟合；该fit域`0xa619e4a1`与本实验域相异。
- 新域冻结：train=`0xd94c17d1` (n=1500)，test=`0xd94c17d2` (n=2000)，shift=`0xd94c17d4` (n=1000)。均k=4、4320窗、windowSec600、changeIndex720、正常shiftDelta0/漂移shiftDelta3。`0xd94c17d3`因预运行域审计发现与源码域常量宽超集碰撞而弃用；选d1/d2/d4只看种子集合不交审计、未看任何新域结果。
- 域审计`audit-fresh-domains.mjs`：扫`prototype`所有.mjs的8位十六进制常量+已冻结P29/P29B域，每个常量取mixSeed索引0..11999作旧种子超集（671,966个）；候选train/test/shift种子全部（4500个）与超集交0，候选内部交0。证据内嵌审计对象。
- 同P29：参数数差7，正常误报目标.005由train 1500条流的似然比CUSUM最大值定阈值；`allowed=floor(.005*1500)=7`、trainFA=7；留出test 2000条正常流的FA；固定Δ网格{8,10,14,16}（不含真12）、knownDelta=10、等权混合；漂移1000条。

## 3. 判据、预算、停止线

- **Q1（效果门槛，严格同P29/P23）**：留出2000正常流FA率≤1.0%；1000条漂移流60窗内检出≥80%；全部被检出者延迟中位≤30窗。三项全过才Q1 PASS；否则按观测结果判REFUTED（或INCONCLUSIVE超时）。
- **Q2（预算）**：从脚本开始到评估结束墙钟≤120s（含域审计、生成、train/test/shift；不含最终证据写盘）。超时则本轮INCONCLUSIVE，即使点估计过也不算预算内确认；不事后加机器/缩样本重抽同一数据。
- 仅一次运行、不重试同一预注册；若失败，保留完整证据。不得把P29 stage2的77.6%/33与P29B结果挑选混报；分别呈现。
- 预注册标签：三项全过且≤120s → “P29B复核过”；任一效果门槛未过且≤120s → H29B REFUTED（正确模型+近邻Δ仍不够快）；>120s → INCONCLUSIVE（同时报告点估计）。
- 统计小限制：nTest=2000使1%门槛为20条；nShift1000使80%为800条。没有置信区间/多重比较/校准声明的夸大。

## 4. 产物

- 代码：`prototype/stat-sentinel-four-hmm/{run-selected-detector-fresh.mjs,audit-fresh-domains.mjs}`。
- 证据：`prototype/stat-sentinel-four-hmm/evidence/four-fresh-selected-detector-evidence.{json,sha256}`；结果`experiments/PILOT-029B-RESULTS.md`。
- 独立复核用新fresh subagent（非fork）重读原证据并复算种子审计/阈值/FA/检出/中位/预算；复核前不把本实验写成已验证。
- 上传：否。GitHub保持dc7e6dca…。
