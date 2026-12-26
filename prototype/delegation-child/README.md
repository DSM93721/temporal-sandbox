# Delegation-Child 微原型（PILOT-003 / TS-35）

一个逻辑角色边界烟雾试点：隐藏三类故障之一 → 生成有界沙盘内景包与独立答案键 → 只让一个全新子 Agent 读取该包并诊断 → 父只接收短 JSON 反馈 → 独立评分器读取答案键评分。

- 预注册：[../../experiments/PILOT-003-child-investigation.md](../../experiments/PILOT-003-child-investigation.md)
- 结果：[../../experiments/PILOT-003-RESULTS.md](../../experiments/PILOT-003-RESULTS.md)
- 本轮证据：`evidence/challenge-fb3a88150c4ad479/`（公开版仅含 bundle、child-report、score；hidden-key 不随公开包发布，因为其答案已在评分结果中揭示）

## 文件

| 文件 | 作用 |
|---|---|
| `sandbox-model.mjs` | 三故障单服务台模拟：server outage、arrival burst、service slowdown；输出名义世界、有界遥测、告警与完整事件（完整事件不交给子 Agent） |
| `make-challenge.mjs` | 用 `crypto.randomInt` 等概率抽一个故障，生成 `bundle.json` 与 `hidden-key.json`；CLI 不打印故障，只打印路径/哈希 |
| `score.mjs` | 独立评分：解析子 Agent 反馈、校验字段/词数/证据、对比隐藏诊断；打印评分 JSON 到指定文件 |
| `test/delegation.test.mjs` | 5 项自测：三故障告警/26 小时遥测、三模式可区分、包不泄漏标签、评分器好坏例 |

## 复现方式

```powershell
node --test research-temporal-sandbox/prototype/delegation-child/test/delegation.test.mjs
node research-temporal-sandbox/prototype/delegation-child/make-challenge.mjs
# 把一个 fresh 子 Agent 的最终 JSON 存成 child-report.json 后：
node research-temporal-sandbox/prototype/delegation-child/score.mjs --key <hidden-key.json> --report <child-report.json> --out <score.json>
```

正式抽题只做一次；不要看到结果后重抽或修改评分规则。

## 这是逻辑边界，不是安全隔离

子 Agent 与父在同一台机器、共享同一文件系统权限。只靠题面限定“只读这一个包、不得读答案键/脚本、不得查其他文件”；没有独立 OS 账户、容器或防火墙，因此恶意或越界的子 Agent 可能绕过。本试点仅问：在合作式独立调查设定下，父能否只凭一个受控包得到结构化、可核对、通常正确的回报？不把结果写成安全隔离或普适准确率。
