# H70 独立验证报告

- 验证者：fresh `h70-verifier`；未参与设计、实现或盲跑。未调用任何 LLM、reader 或额外盲测；只读原始产物/依赖/会话日志，在 `.tmp/h70-verifier/` 写复算脚本和中间结果。
- 取证日期：2026-12-27（Asia/Shanghai）。
- 复算产物：`.tmp/h70-verifier/verification.json`（逐 seed 数值、prompt 状态、边界测试、哈希）、`sessions_audit.json`、`final_checks.json`。以下关键值已直接写入本报告。

## 1. 结论摘要

| 项目 | 独立 verdict | 依据 |
|---|---|---|
| 运行前冻结 | **成立（内部日志/时间戳证据）** | PREREG 最后修改于 02:47:19.810Z；coordinator 02:47:27.958Z 才创建；builder 到冻结时只写脚本/跑离线合成测试，无 seeds 8301–8306 rollout。 |
| Q1 可行性 | **PASS** | 六答案独立严格解析、有限、5×11、全在 [0,3100]；环境重放均恰 5 LLM+25 B*；无 fallback/重试；六个 reader 各只成功 `read` 自己的 prompt，最终答复与落盘答案逐字节相同。 |
| Q2 盲测效果 | **PASS** | 独立从 gym-invmgmt 重放：6/6 `W>B*`（门槛 ≥4）；平均增益 **+8.201902906%**（未舍入，门槛 ≥+1.0%）。 |
| Q3 机制审计 | **描述性通过；不是纯度通过** | 3 `event`（均在 t=15）+3 `scheduled`；所有 seed `wake_start=16`；无 t<15 早报；仅 8301 在 watchdog 后另有事件（21、25），未触发第二次唤醒。 |
| C1 父成本 | **按可观测返交快照 PASS；字面“父会话结束时”最终值未独立观测** | 根日志中 `rel_metrics` 实测 1,642,031 < 6,100,000；取证时根日志 21 条 assistant usage 合计 1,869,648，也 <6.1M，但验证者返回后父还会增加。 |
| 流程条款 | **发现一处实质文字-日志差异，全流程“零偏离”PASS 不成立** | PREREG §6 写 monitor 实现/测试由 coordinator 完成；实际由根在 02:42:00 派出的 `H70 prereg builder` 完成，coordinator 从未实现或测试。详见 §6。 |

Q1/Q2/C1 是彼此独立的数值/可行性判据，以上分别成立；Q3 无“纯度 PASS”判据可满足。

## 2. 独立方法与复算命令

1. **事件规则**：直接从 `plan.json` 的 D 用独立闭式 OLS 重算 t=8..29 的 `F_t`、四个 expanding 残差、`sigma=max(sqrt(sum e²/3),3)`、`z=(D-F)/sigma`、`z>=2 且 D>=45`、`trigger=min(first,15)`、`kind=event iff first<=15`、`wake=trigger+1`。未调用 `hybrid_h70.derive_trigger` 来计算本题结果（只把交付 parser 用作了下述对抗边界测试）。
2. **环境与策略**：直接 `CoreEnv(...).reset(seed=...)`；根据冻结参考源码的公式自己写了独立默认 B* base-stock（移动均值/样本方差、库存位置、分厂 tier multiplier、按价/提前期权重分配、3100×0.35 上限和最终 clip）。重放没有调用 `blind_run.rollout_baseline`、`blind_finalize.replay`、`LLMPolicyAgent` 或 `BaseHeuristicAgent`。仅用 `blind_run.STATIC` 作静态文本模板来逐字核对 prompt；动态状态完全由自己的环境轨迹算出。
3. **答案**：读 `answers/` 原始文本，独立 `json.loads`（拒绝重复键/NaN/Infinity、非数字、非有限、错误形状/越界）；合法后把原始五行矩阵直接喂给环境，在 t=16..20 使用答案动作、其余 25 期用上述 B*。未裁剪、未补造。
4. **Reader/账本**：用 `decode-session.mjs` 解码七个指定子会话和根会话；逐条检查 assistant/tool call/tool result/usage、最终文本、写入内容；另独立解码并扫描全部 **216** 个压缩会话的 descriptor labels。
5. **运行环境**：bundled Python 缺 scipy，改用 coordinator 同一 experiment venv；不安装依赖，不重跑盲测。

实际复算命令（从工作区根）：

```powershell
$py='<workspace>\research-temporal-sandbox\.venv-tsbad312\Scripts\python.exe'
& $py -X utf8 .tmp/h70-verifier/verify_h70.py
& 'node' .tmp/h70-verifier/verify_sessions.mjs
& 'node' .tmp/h70-verifier/final_checks.mjs
& $py -X utf8 research-temporal-sandbox/experiments/h70-invmgmt-hybrid-blind/test_logic.py
```

`verify_h70.py` 还独立重放了 B* 并逐项输出实际 D、B*、W、增益、动作来源 schedule、答案 min/max/sum、OOB、prompt/state packet；`verify_sessions.mjs` 重新枚举日志/usage；`final_checks.mjs` 将原始日志与 `cost_h70.json` 对账并检查 coordinator writes。交付的 22 个离线单测本次重跑 **Ran 22 tests, OK**；下面的 parser 对抗样例为本次另加。

## 3. Q2 独立数值（从环境与原始 answers 重放）

动作顺序均确认为 `["baseline"]*16 + ["llm"]*5 + ["baseline"]*9`（8304–8306 的 W 与交付值仅有约 2.27e-13 的浮点求和取舍；8304 的 B* 与 plan 也只差 2.27e-13，其余为 0）。D（四舍五入到 0.1）和全部 z/pred/sigma 行与 plan 完全一致（本次独立闭式计算的每项最大差为 0.0）。

| seed | B* 独立重放 | W 独立重放 | 增益%（全精度） | 结果文件三位小数 | 胜 B* | LLM/B* 期数 | 订单 min/max/sum | block_subtotal |
|---:|---:|---:|---:|---:|:---:|:---:|---:|---:|
| 8301 | 1494.60345253 | 1578.51946773 | 5.614600653 | 5.615 | 是 | 5/25 | 0/104/400 | 436.967 |
| 8302 | 1437.14038418 | 1629.87698356 | 13.411118462 | 13.411 | 是 | 5/25 | 0/105/790 | 402.639 |
| 8303 | 1532.41737531 | 1676.02270169 | 9.371162759 | 9.371 | 是 | 5/25 | 0/85/715 | 451.779 |
| 8304 | 1626.61595819 | 1721.67742371 | 5.844124732 | 5.844 | 是 | 5/25 | 0/70/500 | 467.945 |
| 8305 | 1527.45182428 | 1673.50769814 | 9.562060914 | 9.562 | 是 | 5/25 | 0/120/820 | 473.015 |
| 8306 | 1560.11081333 | 1644.48706524 | 5.408349919 | 5.408 | 是 | 5/25 | 0/135/685 | 476.328 |

- `n_valid=6`，严格 `W>B*` 为 **6/6**；平均增益 **8.201902906468527%**，中位数 7.607643745538107%。门槛为至少 4 个严格胜且平均增益 ≥1.0%，均通过。
- 所有答案元素都是 JSON 整数，min=0、max≤135，sum/min/max/block_subtotal 与 `results_h70.json` 逐项相符；W 与结果文件的差值最大 2.27e-13，源为浮点环境重放，不是数值分歧。
- 环境动作界实测 low=0、high=3100、backlog=False；原始答案全部在界内且无裁剪。

## 4. Q3 机制与边界

| seed | t=15 z / D | t=15 alarm | 全部 alarm t | first_event | trigger/kind | wake |
|---:|---:|:---:|---|---:|---|---:|
| 8301 | 1.231923 / 76 | 否 | [21,25] | 21 | 15 / scheduled | 16 |
| 8302 | 1.981713 / 66 | 否 | [] | null | 15 / scheduled | 16 |
| 8303 | 2.606644 / 64 | 是 | [15] | 15 | 15 / event | 16 |
| 8304 | 2.667223 / 82 | 是 | [15] | 15 | 15 / event | 16 |
| 8305 | 5.744915 / 68 | 是 | [15] | 15 | 15 / event | 16 |
| 8306 | 1.518993 / 65 | 否 | [] | null | 15 / scheduled | 16 |

- **event=3，scheduled=3；全是 wake_start=16；t<15 早报为空。** 8302 的 t=15 z=1.981713 虽很接近 2 且在 D≥45 一侧，但全精度双精度严格 `<2`，不得报警；8301 的 t=8 z=1.812850<2（即使 D=45）也不报警。
- 唯一“首事件晚于 watchdog”的 seed 是 **8301**：first_event=21，trigger 仍为 scheduled/15/wake16；21、25 两个事件都完整保留但不再唤醒。不能将它说成事件触发；也不能把 8303–8305 的 t=15“event”说成早于 watchdog 的提前唤醒。
- 实际六次执行都是 t=16 才进入 5 期 LLM 块；机制是 **event+有界沉默 watchdog 的混合**。Q3 只支持“3/3、无 t<15 早报、8301 有被 watchdog 覆盖的后续事件”，不支持“纯异常唤醒有效”或任何“纯度通过”。Q2 的正收益也没有被本设计隔离归因给 event 通道。

## 5. Q1、reader 日志、prompt 无泄漏检查

- 六个 answer 均存在；独立 parser 与原 `parse_orders` 均严格接受，顶层唯一键 `orders`、5×11、有限 JSON 数字非布尔、全在 [0,3100]。`results_h70.json` 的 `q1=true`、`fallback=false` 与独立重放相符；无缺失、无替代、无重试。
- 每个 reader：`assistant/message` 恰 2 条、`turn/start`=1、`turn/end reason=completed`、tool call 恰 1 次且 name=`read`；参数只有自己的 `prompts/seed<k>.txt`；tool result `isError=false`、meta.path 同一文件；首条 assistant 含该 read，末条只含最终 JSON；final 之后工具调用数 0。最终答复与 `answers/seed<k>.txt` **逐字节相同**（141/143/142/142/146/143 bytes）。六个最终答案的 SHA-256 见 §7，与落盘 answer hash 一致。
- Coordinator：恰 **6** 次 `subagent` 调用，时间 02:47:50.872–.884Z，分别只派 8301–8306 的 fresh reader；六次 answer `write` 的 content 与对应 reader final 及落盘文件字节相同，且在各自 reader 完成后才写；没有 dispatch 失败或额外 reader。七个指定子会话各一个 turn，无复用、后续调用或重试。
- 独立全量扫描 216 个会话：`H70 blind coordinator` 1 个、`H70 reader 8301..8306` 各 1 个；成本范围内 **missing=[]、duplicates=[]**。另外存在冻结前 `H70 prereg builder` 与冻结后受允许的 `H70 independent verifier`，它们是流程/范围披露，不能算作额外 reader。
- **无未来泄漏（对本题实际 prompt）**：六个 prompt 与用“自己从 B* 环境算出的 t≤15 状态 packet + 冻结 STATIC 模板”生成的文本 **逐字完全相同**；`states/seed<k>_plan.json.state_packet` 也全部等于独立 packet。动态键只有 t=s 的当前库存/在途、`D[:s]` 最近至多 5 期、reward/unmet 到 `s-1`、累计到 `s` 前；`periods_remaining` 与任务 `t=s..s+4` 是行动跨度提示，不含未来已实现 D/reward/X/Y。s=16，故只注入至 t=15。`in_transit` 是 start-of-period s 已知的旧订单管线，非未来观测。脚本的 baseline 首次 rollout 后才选 s，并用同 seed 第二次 B* 路径生成状态；独立从第一次路径直接重算也与 prompt 逐字一致。
- **Parser 反例测试（代码边界，不是已记录答案失败）**：交付 parser 正确接受恰为 0、3100 的有效答案；拒绝 NaN、Infinity、-Infinity、1e999、布尔、字符串数字、4/6 行、10/12 列、额外/缺失顶层键、markdown 包裹、重复 `orders` 键、空串。对于 -0.001 与 3100.001，纯 JSON parser 会先解析成数，但 `bounds_summary` 给出 `out_of_bounds=1` 且 finalize replay 明文拒绝裁剪，所以全判据会拒绝。实际六答案无这些情况。

## 6. 冻结、角色与过程差异

**时间顺序（原始文件 mtime / 解码日志 UTC）**

| 事件 | 时间 |
|---|---|
| 根初始 `rel_metrics`（仅诊断 247,329） | 02:41:23Z 左右 |
| 根派 `H70 prereg builder`；创建于 | 02:42:00.344 / .377Z |
| builder 写脚本/PREREG、运行离线合成测试 | 02:44:54–02:46:18Z；pwsh 仅 py_compile、test_logic、node --check |
| builder 返回；根 apply_patch PREREG §6；最终 mtime | patch 调用 02:47:19.762Z；mtime **02:47:19.810Z** |
| 根派 `H70 blind coordinator`；child 创建 | 02:47:27.927 / **02:47:27.958Z** |
| coordinator 首次 read PREREG | 02:47:30.327Z |
| plan.json / prompts 写入 mtime | 02:47:46.695Z / 02:47:45–46Z |
| 六个 reader 创建 | 02:47:50.915–.958Z |
| results / cost 写入 mtime | 02:51:04.878Z / 02:51:30.814Z |
| 根 `rel_metrics`（coordinator 返回后） | tool call 02:51:31.041Z，result 02:51:31.066Z |
| 根派独立 verifier | 02:51:45.280Z |

- builder 日志的 34 个 tool call 中无 subagent/LLM 调用；pwsh 全部是离线编译/22 合成单测/node check。未发现 blind seed 的 rollout、读取答案或 reader 调用。因此“PREREG 在 coordinator 盲跑前最终冻结”有直接内部证据；它是文件 mtime/日志证据，不是外部可信时间戳或抗篡改证明。
- **差异 R1（实质流程不一致）**：最终 PREREG §6（`PREREG.md:56`）称“monitor 规则的实现/测试、盲跑脚本执行、reader 派发、答案收集、finalize 都由 coordinator 完成”。原始日志显示 coordinator 的前两个工具是 `read PREREG`、检查无 plan 后运行 blind_run；它**没有实现/测试 monitor**。H70 的 PREREG、四个脚本、测试由根在 02:42 派出的 **`H70 prereg builder`** 完成（builder session `<session-id>`；34 tool calls，24 assistant messages）；根在 coordinator 创建前 8 秒把 §6 写给 PREREG。冻结前派实现者本身未接触盲 seeds，未使 Q1/Q2/C1 数值判据失效，但这与 §6 最终文字相矛盾，不能称“角色/流程完全按预注册、零偏离”。
- 其余：单次盲跑、1 coordinator+6 readers、每 seed 一次唤醒、无重试在日志中成立。Q1 针对 reader 的只读边界通过；R1 属于实现/测试归属与过程声明，不是 reader 越界，也不是答案或 replay 数值失败。

## 7. 输入/证据 SHA-256 与 C1 成本

### 7.1 主要输入与产物 SHA-256（全文件字节）

| 文件 | SHA-256 |
|---|---|
| `PREREG.md` | `ab0122106b5e10c8f13bb24c7d00d69dc686d8d4fdf49b0e318f6a92ade97767` |
| `blind_run.py` | `decda43d132abd724f38b4108bedb37ebbe8c96ba55fa56c9135f0bc2d4d3cc7` |
| `blind_finalize.py` | `43b9dd2d1d7be8eeda38add26c3ee622793c05a78324c2a15b5188467ab75956` |
| `hybrid_h70.py` | `6bfbf7850aa30ea79f276fcf759a572253d030f05077e22490ef6adaeaefba82` |
| `plan.json` | `cdaf30c55e654cfe018d746336ed8198f7042c4b449a744f353e211a8e296cff` |
| `results_h70.json` | `9b90146a0a9d807889804334ddeacc15e5d18dd35a86cec4c0f497ed1529a60a` |
| `cost_h70.json` | `d22e0d72b591d6de8fe1b62aaf2debeb022eb4df03f0a7094d973cdfa232a4b9` |
| `test_logic.py` | `2815a39b360c928af0a68c33b84d9c88659380c2e41e5e9a636a9dfb5262dc2f` |
| `extract_cost_h70.mjs` | `92a997a1598ecb83d57b3cb3b7adbbea0301325a55b978fcd9ee3c490bbc8f2f` |
| `deps/gym_invmgmt/core_env.py` | `446a2b807bc18fb01aff591259f97cf808fb41bdf9fceaa41233bcfc5703b254` |
| `deps/gym_invmgmt/demand_engine.py` | `868f12ef2ad9691d19dfc6833788559fcf6400a59d6f9004f106f0578890fce3` |
| `deps/gym_invmgmt/network_topology.py` | `e3715389f33547724b0d7b2e3fb875e9d95a846fe3a1c5973e9b391b171e9f20` |
| `ref/agents/llm_policy_agent.py` | `97fcb037d46aa5e871a2c00b4d16b38ae37e85fe418fa0395e844f63c6572925` |
| `ref/agents/heuristic_utils.py` | `da3021f79e3b226096786e9e163044beee099a38aabdec04f2367c1d51b1ff25` |

Prompts 与 states 的 SHA-256：

| seed | prompt SHA-256 | state SHA-256 |
|---:|---|---|
| 8301 | `ecbee4cfdf5e1561e1784a24ec634628a2f1bc5739bd8b851f30b1f1f11a19ad` | `42a76a692ff76b01851ba55c6cd57d79194d5a64168acd9c1595177bf59d914f` |
| 8302 | `52d8fb7ed47523c4471ed35929335baeb5ed04f4b6c76846b1845c527e3de943` | `d5f32833fcbb47cb2e7df7f67ec481fee0125f7ec51cfd300733dcd3486925e6` |
| 8303 | `08d3ef944bcbba26fb7e0de7a63160c1be5f7c2e55ed8e07032766c0674a16a2` | `ccb54eaa244b5ad92db3ea5048a7d5b47cd8c642aff6060f76630a6fc4e98023` |
| 8304 | `784fdcce1c32e1b030678a704e2aa9fa09a76597c8abcd9b736453ca07c28cb4` | `6e64fd1b9a574ad75e169076b37e5ee87059eabad2ec842e1a50ebc2ae4e3102` |
| 8305 | `6e83d5ed2881c7be04bc8fb199fe2be89297664cbc7c0a896aeaf68c4a65f097` | `aba52e01907dba9ea0b53ca56efc34315e1988719f2aa634c5911bb61b5b5e04` |
| 8306 | `3d89189816bfe753b4c1431ccc645289dbffca5a6c5fc57c972eff4d2df75882` | `a743e2756f33dad6f01cdc76412900aeed1aaa3ceffb978b41ab3928454a3a3c` |

原始 answers（其字节也与各 reader 最终 assistant 文本相同）：

| seed | answer SHA-256 |
|---:|---|
| 8301 | `2cc89f50d697def061659223cf5c2d3c0c7856873b62b185a0b954b42c50744a` |
| 8302 | `f863b3603916381615c3333ae5fe73f4ad3d960ef12d6403144680ced44b3bbc` |
| 8303 | `9f0505e0fa33e985d09649e0b44bf362a89f3beacf4f432c1c38720a5cd0b433` |
| 8304 | `279b06723fd839150368ce775537032d521f05f4bf5964fda90a8137e9517112` |
| 8305 | `a38c9a4b01c0e91d806e3bb2ff097ea812ca11d660daa68b87f59610d13ed0e1` |
| 8306 | `76f289f26f2d0b8fb784d9d4831c914cc7cbc853582073379b3a20a75217aa9e` |

七个成本子会话压缩日志及根日志（`session.v4.jsonl.zstd`）SHA-256：

| 会话 | SHA-256 |
|---|---|
| `H70 blind coordinator` / `<session-id>…` | `12192f465d4a003e8346aef1fecac466a315a860fca2b4a9b5a1ae5093fff44d` |
| `H70 reader 8301` / `<session-id>…` | `25dff0e185e88ed4dba6b979956a3dabbf04d1cc29c826497ebac8dafdedd30b` |
| `H70 reader 8302` / `<session-id>…` | `ad8b725aa600efa534ca99eb776e20dad452eed7e6100032bc4ec22ecbddd3a0` |
| `H70 reader 8303` / `<session-id>…` | `37a7a1db195e79975df31c68745d881bed5bb6296769aeda46f0a41893a8f30d` |
| `H70 reader 8304` / `<session-id>…` | `3b82436cf43a090d4915d27e6069b51c4077c7a5c44cd6ab22005f4faea1bf69` |
| `H70 reader 8305` / `<session-id>…` | `c73ded2c0ac25b6f6ca0bae18f1bfbbc116bc59bc71230cae5e99ad8c81b784b` |
| `H70 reader 8306` / `<session-id>…` | `2e43957232701882ec7b93b621069a2ab596a42c57be567a0d1aeb134e908d3d` |
| root `session-<redacted>`（取证时） | `013056ae1db1fa75814bfff5187fb6e67d3586712114dc4433c2ca8594c842a9` |

独立验证脚本：`.tmp/h70-verifier/verify_h70.py` SHA-256 `1dbd8bb51efd1ad81c40374470facb5e2ea78ae328254580eff2082653413791`；`.tmp/h70-verifier/verify_sessions.mjs` SHA-256 `f5630afcc7387bf91e2303982d4aa61a774afbfef8e0ba51d182b1be372623c1`。更完整的 mtime/bytes 与辅助脚本哈希在 `verification.json`/`sessions_audit.json`。

### 7.2 C1 对账

| session | input | output | cacheRead | cacheWrite | total |
|---|---:|---:|---:|---:|---:|
| coordinator | 10,012 | 4,787 | 454,656 | 0 | **469,455** |
| reader 8301 | 4,170 | 24,550 | 43,136 | 0 | 71,856 |
| reader 8302 | 4,043 | 15,598 | 43,264 | 0 | 62,905 |
| reader 8303 | 4,071 | 17,259 | 43,264 | 0 | 64,594 |
| reader 8304 | 4,068 | 18,777 | 43,264 | 0 | 66,109 |
| reader 8305 | 4,063 | 30,701 | 43,264 | 0 | 78,028 |
| reader 8306 | 4,065 | 18,563 | 43,264 | 0 | 65,892 |
| readers 合计 | 24,480 | 125,448 | 259,456 | 0 | **409,384** |
| coordinator+readers | 34,492 | 130,235 | 714,112 | 0 | **878,839** |

- 独立解码每个 assistant 的 `data.usage` 并与 `cost_h70.json` 的 sessions/groups/totals 对账：七个 `usageEqual=true`，全部 `totalTokens=input+output+cacheRead+cacheWrite`；coordinator assistant=16、每 reader=2，**missingUsage=0**。所有 `step/start`=assistant 数、`step/end` 相等；usage 字段只出现在 assistant 的 `data.usage` 与同一调用的 stream usage 副本中（stream 不应重复计）。未发现未计的模型步骤/额外工具调用。独立全量扫描的 labels 计数、missing、duplicates 与 cost gaps 一致。`spanMsSum=964,225ms` 是重叠子会话的时长和，不是墙钟；coordinator 自身 span 224.335s，声明七会话远低于 20 分钟。
- 声明范围内成本 **878,839 < 登记 1,500,000**（若预算指 coordinator 子树）。但这一口径**不是全 H70 总成本**：冻结前 `H70 prereg builder` 自己另有 **1,643,098 tokens**（24 assistant，缓存读 1,567,872），不在 `cost_h70.json`，也不在根 `rel_metrics`；验证者成本也未计入。不能将 878,839 当作全流程实际开销或净成本。
- 根父日志：`rel_metrics` 在 02:51:31.066Z 的 tool result 原文含 `totalTokens: 1642031`、`modelCalls: 19`；独立把根日志前 19 条 assistant 实际 usage 相加得 **1,642,031**，与同一日志 02:41:23Z 的初始四项相加 **247,329** 均吻合。故 1,642,031 是 coordinator 返回后的真实返交快照，而不是累计估算；247,329 只是诊断基线，不能替代返交值或净省。
- 取证时根日志已有 21 条 assistant，usage 合计 **1,869,648**（input 78,502 + output 17,450 + cacheRead 1,773,696），仍小于 6,100,000（余量 4,230,352）。多出的两条在 02:51:45/49 是派验证者/回报触发，说明父级在返交后仍计费；**字面上的“父会话结束时”最终数值在验证者返回前无法观测**，只能断到已观测快照/当前日志 PASS。父与子是分开的累计成本，不能相加冒充净省，更没有把利润差换算成美元或净收益。

## 8. 差异、边界与未测项

1. **过程差异 R1** 见 §6：builder 完成实现/测试，非 coordinator；最终 PREREG §6 陈述与实际日志不一致。它不改变已重放数值或 reader 只读证据，但禁止“全流程严格零偏离 PASS”。
2. **C1 最终时点未观测**；且 C1 只看根会话，不是整个 H70 实验总成本。builder 的 1,643,098 与验证者成本在声明子成本之外，不能声称净收益。
3. **Q3 非纯度**：3 event/3 scheduled、无早报、所有在 t=16 才唤醒；8301 的 t=21/25 事件仅被记录，不能另算唤醒。没有任何“只靠异常唤醒”或纯度通过结论；收益也不能隔离归因于事件通道。
4. **Q2 仅局部相关 pilot**：gym-invmgmt 0.2.1 合成世界、6 个新 seeds、只比较同一世界默认零 token B* 的利润差；没有扣 reader/coordinator/父 token，没有 Oracle、公开发表强基线、真实业务、美元成本、净收益或五维通过。W>B* 是相对局部差，不是理论/公开基准最优。n=6小，无置信区间/泛化证据；“无 t<15 早报”是实际数据描述，不证明未来无泄漏；已用独立状态逐字核对实际 prompt 无未来注入。
5. **证据可复核性**：本验证完全依赖允许的内部文件/依赖/原始日志，没有额外 LLM 盲测或模型调用；文件哈希、压缩会话哈希、独立重放与反例测试均在本报告及 `.tmp/h70-verifier/`。未改任何既有 H70 产物；唯一新增实验目录文件为本报告。

**最后一句：按预注册的 Q1/Q2/C1 判据，H70 的结果为 PASS（Q1 PASS、Q2 PASS、C1 在可观测返交快照及取证时根本地日志均 <6.1M、但字面“父结束时”最终值未测；Q3 仅描述性：3 event+3 scheduled、无 t<15 早报、非纯异常/无纯度通过）；但 PREREG §6 角色归属与原始日志不符，所以“全流程严格按预注册、零偏离”不能判 PASS；被证伪的只有纯异常唤醒/零流程偏离等过度声明，未测的是最终根终值、净收益、Oracle/公开强基线及五维结论。**
