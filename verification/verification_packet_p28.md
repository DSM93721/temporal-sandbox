待核结论（只核查6条；不要修改文件、不要重跑覆盖evidence脚本）：
1. P28 evidence sha256=c669c291b0d6fedd9d77644a6897acd607193d05d6a9e4b52f7bd25c019460b5；elapsedMs≈27370.55≤60000。
2. P25 reference证据sha=1b8f89b64770fb3bfec3878a025bc419857fd0a292847c47f20abb705ea9b2dd；读取P25 fittedModel λ̂/T̂；test域0x7e54d7c3共4000条正常k4 true4流；oracle4 λ=[8,16,28,44]，T对角.95/非对角.05/3。
3. 平均每窗loglik fit3=−3.4088146654783085、oracle4=−3.1378784473958325；mean Δ=+0.2709362180824758 nats/窗；总Δ=4,681,777.85 nats。
4. 4000/4000条流Δ>0，4000/4000 Δ>BIC罚29.298537384333546 nats/流；median/min/max per-stream Δ=1167.83/780.08/1578.71 nats。
5. 强信号判据（meanΔ≥.02且正例≥90%）成立；只是oracle4上界，不宣称已做4态EM或可部署模型选择。
6. 算法：每流用通用HMM前向计算fit3与true4 loglik，同一批流；未使用漂移数据；应与P25证据中的testFAR/检测结果无混。
来源（<workspace>\research-temporal-sandbox\）：
- prototype\stat-sentinel-known-delta\evidence\model-selection-probe-evidence.json、model-selection-probe.mjs、evidence\four-confirm-evidence.json；
- 预注册 experiments\PILOT-028-model-selection-signal-probe.md；报告 experiments\PILOT-028-RESULTS.md。
请独立校验哈希/耗时；抽查前若干条流重算3态/4态前向LL与Δ；核对均值/正例/BIC罚（可用Node只读内存，不写evidence）；确认oracle4参数与P25拟合来源、强信号判据及边界。返回PASS/FAIL、关键独立数字和反例。

