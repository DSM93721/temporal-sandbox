# P29 独立复核记录（fresh subagent verify-p29-fitted）

- SHA256三份证据均匹配旁文件；stage2 sourceModel evidenceSha与stage1真4一致。
- 逐条重算 ll3/ll4/delta/bicDelta：长度4000、有限，重算差0；BIC罚29.298537384333546。真4 4000/4000超罚（100%，Q1 PASS）；真3 0/4000超罚（0%，Q2 PASS；1834条delta>0均未过罚）。
- 独立从冻结真4 fit域重跑EM得相同λ/T/LL（收敛8轮）；stage2确从stage1 fits.k4读取、未oracle未重拟合。Stage1四域与旧mjs/md扫描种子0交。
- 从trainingMaxStats重算阈值11.75662692517284/allowed10/trainFA10；重跑4000正常test复现FA16/4000=.004；由delaysEver重算60窗776/1000=.776、全部998检出者中位33（60窗内者中位26非主指标）。FA PASS、60窗FAIL、中位FAIL。
- timing.elapsedMs=156706.4769ms>120000，超时36.706s；stage1真4/真3=66980.2896/74948.0145ms≤120s。同意Q3 INCONCLUSIVE且点估计失败。
- **额外反例（已回写披露）**：stage2 priorDomains漏P5 CORR_DOMAINS test 0x7e57b202（n=5000）；实际stage2 test[3041]=P5 test[882]=0xa7523f44、stage2 shift[882]=P5 test[3041]=0x3df27f08。故“与所有旧域0交”不成立，Q3本已INCONCLUSIVE；Q1/Q2不受影响。脚本已补P5三域防止未来重跑。
- generic-em测试4/4 PASS（约14.9s）；未发现Q1/Q2/Q3数值重算错误；alerts只存1000条shift告警，留出FA由验证者重跑复现。
