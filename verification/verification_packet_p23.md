待核结论（只核查以下6条，不沿用主代理结论）：
1. P23 evidence sha256=de5f678f27291e3e5e34ed4b0b597dd4a005bd3a8020ef657cb60b9895d01eef；elapsedMs≈89048.07≤120000。
2. 第三新域fit/train/test/shift规模400/2000/4000/1000、共7400 seeds全唯一；与旧THREE_DOMAINS最大前缀(400/1500/4000/1000)交集0，与P21域(400/2000/4000/1000)交集0。
3. 新域k4独立EM converged=true、9轮、fitMs≈15.944s；λ=[7.9951682,23.9945383,40.0130449]，λ/4=[1.9987920,5.9986346,10.0032612]（误差≤.30）；T对角[.9495983,.9496798,.9498268]、非对角最大偏差.000425（过.02/.01门槛）。
4. N主臂等权Δ={8,10,14,16}不含12：h=11.487595594951152，allowed=10、trainFA10；留出正常31/4000=.775%；+3 60窗检出948/1000=94.8%，这些延迟中位19，变点前FA0，最终1000，120窗998/中位20.5，240窗1000/中位21。
5. Q2应PASS：FAR .775%≤1.0%、60窗94.8%≥80%、中位19≤30。但FAR .775%高于描述性更严线.75%（31 vs30条），不能称达到.75%；Q4 89.048s≤120且未上传GitHub。
6. N平均normal/post-change ell=-1.1998564765/+0.6403708297；generatorSanity mean24.0722002、var194.8865244（目标24/194.6667）；dense-delta.test.mjs应2项全过。
原始源（<workspace>\research-temporal-sandbox\）：
- prototype\stat-sentinel-known-delta\evidence\dense-delta-evidence.json（sha above）、run-pilot-dense-delta.mjs、evidence.mjs、rate-rng.mjs、test\dense-delta.test.mjs；
- 预注册 experiments\PILOT-023-dense-misspecified-delta-grid.md；报告 experiments\PILOT-023-RESULTS.md。
请独立：校验SHA256；从原始JSON的horizons/delaysEver/alerts重算N真实n/中位/率/变点前/最终、核阈值/allowed/trainFA；确认0.5%标定用本域2000train最大CUSUM；核对新域与前域不交（直接构造）；检查Δ集合不含12且equal logmeanexp-log4；运行dense-delta.test.mjs；找推翻Q2 PASS或数字/口径的反例。不要修改文件、不要重跑覆盖evidence的脚本。返回PASS/FAIL、真实n/中位等关键独立数字和测试结果。

