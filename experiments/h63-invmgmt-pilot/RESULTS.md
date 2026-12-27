# H63 结果：gym-invmgmt 单场景端到端 pilot — 告警唤醒 LLM 策略未加值（Q2 FAIL）

> 2026-12-27 00:0x Asia/Shanghai。预注册见 `PREREG.md`（LLM 调用前写）。**判定：Q1 PASS；Q2 FAIL；Q3 记录；pilot n=1，不声称五维/净收益。**

## 1. 结果总表（冻结世界：A_Core|base|trend+seasonal+shock|GW:False|BL:False，seed 42，30 期，lost-sales）

| 臂 | 说明 | profit | vs B* 1553.70 | Oracle gap | LLM 调用 | tokens(total=in+cache+out) | 墙钟 |
|---|---|---:|---:|---:|---:|---|---:|
| B0 | 官方 sS blind（零 token） | 1466.609882852992 | −87.09 | 28.09% | 0 | 0 | ~0.1s |
| **B\*** | 确定性默认参数 base-stock 全 30 期（零 token；cheap probe） | **1553.6999051881614** | 0 | 23.82% | 0 | 0 | ~0.1s |
| L0 | 静态 LLM 策略：t=0 一次性给 6 参数（fresh subagent） | 1379.0694948017922 | −174.63 | 32.38% | 1 | **34,359**（in 3,297 + cacheRead 19,584 + out 11,478） | **63.87s** |
| **L1** | **告警唤醒 LLM**：sS 跑 t0–15，t=16 被唤醒给 6 参数直到 t=29（fresh subagent） | **1479.0265113782375** | −74.67 | 27.48% | 1 | **29,843**（in 3,612 + cacheRead 19,584 + out 6,647） | **36.34s** |
| L1-ctrl | 无 LLM 同点切换：sS 至 t=15 后切默认 6 参数控制器 | 1495.6161096903672 | −58.08 | 26.66% | 0 | 0 | ~0.1s |
| 参考 | 官方 LLM-Policy-C（Qwen2.5-1.5B，每 episode 1 次查询；per-seed cache） | 1125.7477510118597 | — | 44.80% | — | 不可得（官方未报 token） | 官方 PlanTime 4.05s |
| 上界 | 官方 Oracle（perfect-information）seed 42 | 2039.41 | — | 0 | — | — | — |

- 受测 L1 参数：`{"demand_multiplier":1.1,"safety_z":1.6,"order_cap_fraction":0.9,"retail_multiplier":1.35,"distribution_multiplier":1.15,"factory_multiplier":1.0}`（JSON 合法、全在界内）。
- 受测 L0 参数：`{"demand_multiplier":1.3,"safety_z":1.8,"order_cap_fraction":1.0,"retail_multiplier":1.0,"distribution_multiplier":0.9,"factory_multiplier":0.8}`（JSON 合法、全在界内）。
- 两个 subagent 的 session log 均显示 `assistant/message`×1、无任何 tool 事件；final 文本分别与 `answers/L1-raw.txt`、`answers/L0-raw.txt` 逐字节一致（`cost-evidence.json`）。**盲态边界**：prompt 中无未来需求/标签；子 Agent 仍与本机同权限，属 prompt 限定而非执行层隔离。

## 2. 判据判定（按 PREREG）

- **Q1 复现 PASS**：`repro_baselines.py` 在 seed 42/123 本地复跑官方 sS/Newsvendor；seed42 A_Core sS 1466.6098828529919（官方 1466.609882852992，差 2.3e-13），Newsvendor 差 0；B_PaperReplication sS 757.5132070651588、Newsvendor 778.6162198709312，逐位一致；seed123 的 sS 1380.3979564117435、Newsvendor 1349.3639838759152 与官方 cache 一致（见 `repro-evidence.json`）。
- **Q2 FAIL**：预注册门槛 = B\* × 1.01 = **1569.2369**，且需 > L1-ctrl（1495.6161）。实测 L1 = **1479.0265** < 1569.2369，且比 L1-ctrl 低 **16.59**（L1 只比 sS 基线 1466.61 高 12.42）。→ 唤醒 LLM 没加值；把“切换控制器”本身带来的 +29.01 都归给 LLM 也不成立。
- **Q3 记录**：L0 = 1379.07，比 B\* 低 174.63、比 sS 低 87.54，但比官方 Qwen LLM-Policy-C（1125.75）高 253.32。静态 LLM 策略在本场景也没超过零 token 基线。
- **Q4 成本观测**：L0 34,359 tokens / 63.87s；L1 29,843 tokens / 36.34s（都来自各自 session log 的 `assistant/message.usage`；墙钟=createdAt→末事件）。无美元折算、无净收益声明。

## 3. 解释与边界

- 在这个冻结世界/seed 上，「告警 → fresh LLM 选 6 个策略参数 → 确定性 base-stock 执行」不优于「同一时刻直接切到默认 6 参数的零 token 控制器」；官方已发布的 LLM-Policy-C（Qwen1.5B）同样低于全部便宜启发式。
- 这只否定这一个 **n=1 seed、单一参数族、单次唤醒** 的实例化；LLM 换更丰富的动作空间/反馈闭环/别的情景可能不同，本 pilot 没有测。
- 世界是 gym-invmgmt 的合成离散事件模拟（厂家/分销商/零售商），不是真实生产系统；“保真/快/隔”均未在本轮测。
- B\* 是我们在 cheap probe 里发现的确定性默认参数策略（全 30 期 profit 1553.70），比官方 sS 略强；它是零 token 基线，LLM 必须超过它才有意义。

## 4. 产物

- 预注册 `PREREG.md`；运行脚本 `run_pilot.py`（读 answers、官方 `LLMPolicyAgent.get_action` 原码执行、输出 `pilot-evidence.json`）、`repro_baselines.py`、`freeze_packets.py`、`extract_cost.mjs`。
- 证据：`pilot-evidence.json`（含 L0/L1 逐期 rewards 与判定）、`repro-evidence.json`、`cost-evidence.json`、`packet_L1_wake.json`、`rollout_sS_seed42.json`、`answers/L0-raw.txt`、`answers/L1-raw.txt`。
- 依赖：不新建全量 venv；`.venv-tsbad312` 的 Python 3.12.10 只读运行 + `deps/`（3.7MB，解包的 gym-invmgmt 0.2.1/gymnasium1.4.0/PyYAML/cp312 等）。临时新建的 `.venv-invmgmt` 只装了 pip（11.5MB），已删。
- 官方参考数字来源：`ref/bench_Oracle.csv`、`ref/bench_s,S.csv`、`ref/bench_Newsvendor.csv`、`ref/bench_LLM-Policy-C.csv`（jsDelivr 取回 `r2barati/gym-invmgmt-paper@main`）。

## 5. 下一步（按预注册判定）

- Q2 FAIL → 不把这个唤醒机制扩到多 seed 当“有希望的方向”追认。
- 若继续这个决策世界：先把“便宜常驻基线”钉为更强的确定性策略（至少 B\* / 官方更强基线），再预注册让 LLM 做**比 6 参数更丰富的决策**（如逐期订货/多期计划并接受反馈），或换一个便宜控制器明显不够的任务；否则本场景的净收益问题答案就是“零 token 控制器已很强，LLM 唤醒不划算”。
