# P39 独立复核记录（fresh subagent verify-p39-wake）

- 同意Q1 PASS、Q2 FAIL、H39按预注册操作定义REFUTED；但“告警包信息论上不足，必须更深证据”只能INCONCLUSIVE，不能加强。
- Manifest/score SHA匹配；六wake字节348/346/346/346/346/348≤512，wake与bundle.wake_report重序列化逐字节一致；无fault明文；隐藏标签2/2/2。复核发现manifest不含明文但含key_sha256；将case01 key故障串替换三候选后仅arrival_burst哈希命中55cea344…，即manifest可被枚举推断标签；子会话未获manifest，日志未见读取。这一盲态边界非硬安全。
- 六报告严格JSON、schema全有效、无多余键；词数68/45/50/50/36/33、各3/3/3/3/3/2证据、数字锚2/2/2/2/3/2；Q1=6/6，Q2=0/6（全inconclusive），gradeP30Report/scoreP39/独立规则三者一致。
- session logs重算六子=23calls/510,320totalTokens/billed502,737/output7,583/cache485,632；逐子calls与token匹配；created08:33:30.079–30.181Z，manifest生成08:33:16.810Z→最后报告08:33:42.9785594Z=26.1685594s。17 tool calls：6 read均本case wake；5 write报告；6 pwsh仅case05写报告其余数字节；未见读key/bundle/其它case/脚本或派子代理（仅日志可见边界）。
- 背景：P30四full-bundle子=340,594，均85,148.5；P39六wake-only均85,053.33，量级近但非同案配对，不能做固定开销/净省因果。
- 关键反例：wake少数聚合数按故障类完美分组 arrival_burst=(37,21385,10945,10440)、outage=(32,17283,8641,8640)、slowdown=(31,17281,8641,8640)；因此包可分离但未给映射的自解释性弱。故0/6是盲态fresh-agent操作假设失败，非信息论不可分；若父知自己的确定性世界模型，可能无需深层调查。P30/P32旧证据未改。
