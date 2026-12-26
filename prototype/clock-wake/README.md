# Clock–Wake 微原型（PILOT-001）

一个零第三方依赖的 Node ESM 微试点：确定性单服务台世界、事件驱动 vs 1 秒步长等价对照、阈值哨兵、有界唤醒包和原始计时。

- 预注册：[../../experiments/PILOT-001-clock-wake.md](../../experiments/PILOT-001-clock-wake.md)
- 结果：[../../experiments/PILOT-001-RESULTS.md](../../experiments/PILOT-001-RESULTS.md)
- 原始证据：[evidence/clock-wake-evidence.json](evidence/clock-wake-evidence.json)
- 父收件箱（只有有界报告）：[evidence/parent-inbox.json](evidence/parent-inbox.json)

## 文件

| 文件 | 作用 |
|---|---|
| `world.mjs` | 纯计算世界：`simulateEventDriven` 下一事件推进；`simulateTick` 固定 1 秒参考扫描（仍只在事件时刻更新与检查哨兵） |
| `boundary.mjs` | 白名单报告生成、512 B 预算检查、父收件箱只装报告 |
| `run-pilot.mjs` | 三场景等价、确定性、独立到达公式、控制场景、9 对计时、证据写盘 |
| `test/clock-wake.test.mjs` | `node:test` 自动测试（5 项） |
| `evidence/` | 原始 JSON、父收件箱与证据 SHA256 |

## 复现

```powershell
node --test research-temporal-sandbox/prototype/clock-wake/test/clock-wake.test.mjs
node research-temporal-sandbox/prototype/clock-wake/run-pilot.mjs
```

计时每次重跑会变；证据里的数值是 2026-12-26 本次运行结果。

## 范围限制

本原型是人工预写的确定性离散事件模型。它证明/检查的只是：

1. 同一语义下，事件驱动时钟跳过空等而不改变到达、完成、最终队列或告警时刻；
2. 在本次 Node 进程里，事件推进远快于逐秒参考循环；
3. 纯本地运行时无需模型调用即可推进；
4. 一个简单确定性哨兵 + 白名单报告能在故障时发 1 条 ≤512 B 的消息，对无故障和短故障安静。

它不证明：自主构造、对现实世界的保真、真实 LLM 会话退场后的 token 审计、OS 级安全隔离、父/子/孙 Agent 端到端实验或净经济价值。不要把 `runtime_llm_calls: 0` 误读成已经完成真实会话的 token 实测。

## 重建证据哈希

`evidence/clock-wake-evidence.sha256` 记录生成时 `clock-wake-evidence.json` 的 SHA256；可用任意标准 SHA256 工具重算。父收件箱中的 `replay_ref` 是预注册故障场景参数的 SHA256 前 16 位。
