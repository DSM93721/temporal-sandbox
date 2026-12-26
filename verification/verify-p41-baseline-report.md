# P41 独立复核记录（fresh subagent verify-p41-baseline）

- 同意H41 REFUTED：Q1 FAIL、Q2 PASS。报告4/4格式有效但仅2/4正确；case03/05对，case01/06错（expected inconclusive而报arrival_burst/server_outage）；词42/48/38/40、各2证据/2数字锚。
- SHA：p41-batch-report 8c6f68ea…651950；p41-score 8cce9e96…89a4，均匹配。子会话68210484为直接fresh；created08:45:48.781Z、first48.803Z、last08:46:06.847Z、report mtime08:46:03.286Z；3条assistant usage合计92,168 tokens（input13,730、output3,430、cache75,008、billed88,738），另有4read+1pwsh共5工具调用，勿与3次usage混淆。
- P30四独立子14calls/340,594tokens；阈值170,297；92,168/340,594=27.060958%，降幅72.939042%；Q2 PASS，Q1 FAIL。
- P30旧score/四report未改；初版p41 scorer把包装`case`当多余键导致0/4valid，修复为剥包装后4valid/2correct，报告哈希/mtime未变；独立对raw和stripped重算复现纯包装效应。
- 限定：该单次batch总token为P30四子27.06%，但质量2/4 vs4/4；n=1batch、四告警、复用已评P30批次；不含父编排/always-on实时成本/延迟/美元/完整净收益；不能证明层级必要或总体准确率。
