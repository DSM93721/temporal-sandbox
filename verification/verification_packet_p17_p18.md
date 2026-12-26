待核结论（仅以下 6 行；请独立重读原始证据，不沿用主代理结论）：
1. P17 A0 mixture: nTest=2000 中 falseAlarms=7；shift n=500 中 60窗内=202、这些延迟中位=35.5、变点前误报=1、最终=499；阈值=11.27531532525375。
2. P17 A1 known Δ=3: 正常误报=6/2000；60窗内=209、延迟中位=37、最终=500、变点前=0；阈值=11.57962084714664；A1正常/变点后平均 ell = -0.36269628759556954 / +0.14513200838538703，总耗时=46776.74ms。
3. P17 pairedShift60: both=190, onlyMixture=12, onlyKnown=19, neither=279；A0/A1 的 120窗检出=364/389，中位=54.5/56。
4. P18 K1 reset: 正常误报=6/2000；60窗内=208、延迟中位=36、最终=500、变点前=0；阈值=11.785635812685285；正常/变点后平均 ell=-0.4042216219889931/+0.14506365137861577；总耗时=34783.26ms；变点后 reset 零窗总数=511。
5. P18 K0 continuous 精确复现 P17 A1（阈值、正常6/2000、60窗209、中位37）；配对 both=202, onlyContinuous=7, onlyReset=6, neither=285。
6. 两轮 Q2 均 REFUTED（均未达 400/500 与中位≤30），Q3 均总≤120000ms、两臂 allowed=5；没有把120/240窗结果回填成60窗通过。
原始来源与哈希：
- P17 evidence: <workspace>\research-temporal-sandbox\prototype\stat-sentinel-known-delta\evidence\known-delta-evidence.json；期望 sha256 47cfd06334f656f08ffb299d9c46234888ed2a285e0dbdfaaa2de8a85bb441cc；生成脚本同目录 run-pilot.mjs + evidence.mjs；预注册 experiments/PILOT-017-known-delta-vs-mixture.md。
- P18 evidence: 同目录 evidence\restarted-known-evidence.json；期望 sha256 4a3fb886ef4259e97bf0d07dd3bd88d13c841eddf922e573dfbe8e15d668299e；生成脚本 run-pilot-restart.mjs + restart.mjs；预注册 experiments/PILOT-018-restarted-known-filter.md。
判据/反例：从原始 arrays（horizons["60"].delaysWithin、delaysEver、alerts、arms.*.baseline.falseAlarms/calibration.threshold）独立数长度/重算中位、阈值比较、哈希；若发现任一数字不一致、Q2 达到门槛、耗时超120s、或报告错误称Q2 PASS，即否决。也请跑两组 node --test（各3项）并报告。

