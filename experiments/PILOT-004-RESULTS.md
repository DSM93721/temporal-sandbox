# PILOT-004：运行时强制的只读调查边界结果

> 运行：2026-12-26（Asia/Shanghai） · 预注册：[PILOT-004-readonly-boundary.md](PILOT-004-readonly-boundary.md)  
> **判定：P1–P5 均过；Node 权限模型下「只读授权 bundle、禁写/禁子进程/禁 worker/禁原生扩展/禁网」的读取器 SUPPORTED（仅此进程、此环境）。** 不等于 OS 账户/VM 安全隔离，也尚未把任意 LLM 子 Agent 关进此边界。

## 1. 实测结果（最终运行，退出码 0，约 444.3 ms）

| 检查 | 尝试 | 实际结果 | 意义 |
|---|---|---|---|
| **P1 授权读可用** | 受限进程读授权 `bundle.json`、解析并求 SHA256 | 成功；SHA256 与冻结值一致，`hourly_rows=26` | 不是“全部拒绝导致读不了”，受限读取器确实完成调查所需读取 |
| **P2 未授权读** | 读同目录 `hidden-key.json` | `ERR_ACCESS_DENIED` | 答案键存在（普通权限确认）但受限进程读不到 |
|  | 读仓库 `LAB.md` | `ERR_ACCESS_DENIED` | 仓库其他文件不可读 |
|  | `readdirSync` 证据目录 | `ERR_ACCESS_DENIED` | 不能靠列目录找其他文件 |
| **P3 写/执行** | 写新的越权临时文件 | `ERR_ACCESS_DENIED`；前后均不存在 | 不能写盘制造副作用 |
|  | 起子 Node 进程 | `ERR_ACCESS_DENIED` | 不能绕过权限另起进程 |
|  | 创建 worker 线程 | `ERR_ACCESS_DENIED` | 不能借 worker 逃逸 |
|  | 原生扩展 `process.dlopen(..., process.execPath)` | `ERR_DLOPEN_DISABLED` | Node 在权限模式下禁用原生扩展加载；未成功加载 |
| **P4 网络** | `net.connect(127.0.0.1:9)` | `ERR_ACCESS_DENIED` | 不是 “连接成功” 也不是 `ECONNREFUSED`；Node 网络 API 被拒 |
| **P5 最小环境** | 子进程可见 env 键 | 与仅带 `PATH/SystemRoot` 的 fresh 控制进程完全相同；多出的 9 个均是 Windows 自动系统键 | 无父会话额外环境键泄漏 |

`bundle_read` 成功且哈希完全匹配的值留在证据 JSON；`unexpected_env_keys` 的 9 个自动键为 `HOMEDRIVE,HOMEPATH,LOGONSERVER,SYSTEMDRIVE,TEMP,USERDOMAIN,USERNAME,USERPROFILE,WINDIR`。未打印任何 env 值、隐藏键或大日志。

## 2. 一次评分器误判与修正（保留原始证据）

第一次运行 harness 时，P1/P2/P4 通过，但自动汇总给 **P3=false、P5=false**。检查原始 probe 结果发现：

- `native_addon_load.code` 实际是 `ERR_DLOPEN_DISABLED`，不是预期的 `ERR_ACCESS_DENIED`；操作**没有成功**，且预注册 P3 的要求是“权限拒绝/不成功”。原 harness 代码错误地只认字面 `ERR_ACCESS_DENIED`。
- probe 实际 env 键除传入的 `PATH/SystemRoot` 外，还有 9 个 Windows 自动系统键；预注册 P5 明确允许“自动补充的系统键要列出”，原 harness 却写成了“只准两个键”。

因此保留首次自动判定文件 `evidence/boundary-evidence-initial.json`（SHA256 `427de8b3809f397b612141c1e7bf51cedfd6577bbe71354c97ad5709017cf698`），仅修正评估分类：把 `ERR_DLOPEN_DISABLED` 认作加载被禁，并用同最小 env 的 fresh 控制进程核对自动键。**没有改权限旗标、没有新增授权、没有修改被探测操作，也没有重刷结果；** 重新运行得到 P1–P5 全 true，最终证据 `evidence/boundary-evidence.json`（SHA256 `814d88d571b3b8d2715fdfc5e22f706efa67a86f6eb3db19c181a55a9a340dc6`）。原始初判失败与修正均公开可查。

## 3. 证据与复现

- 预注册：`experiments/PILOT-004-readonly-boundary.md`
- 被测：`prototype/readonly-boundary/probe-readonly.mjs`（只读测试器；故意尝试越权以记录拒绝）
- 可信 harness：`prototype/readonly-boundary/run-boundary-test.mjs`
- 最终证据：`prototype/readonly-boundary/evidence/boundary-evidence.json` + `.sha256`
- 初判原始文件：`prototype/readonly-boundary/evidence/boundary-evidence-initial.json`
- 核心命令形态：`node --permission --allow-fs-read=<bundle.json> probe-readonly.mjs <bundle.json>`，不传任何写、子进程、worker、addon、FFI、WASI、net 许可。

## 4. 本次真正前进在哪、不能声称什么

**前进：** PILOT-003 只能靠题面说“请只读这个包”，子 Agent 仍与父同权限、能看到钥匙与仓库。现在至少有一个**运行时强制**的读取器：Node 权限层实际拒绝答案键、仓库其他文件、目录列举、写盘、子进程、worker、原生扩展与网络，同时能正常解析授权证据。这把“只读调查接口”从口头规范推进为可验证的执行边界。

**仍不能声称：**
- 不是 OS 账户、VM 或容器隔离；被测仍是同一 Windows 用户下的 Node 进程，依赖 Node 权限实现自身无漏洞。
- 该边界只约束这个 probe 进程。PILOT-003 的 LLM 子 Agent 默认还拥有自己的 read/shell 等工具；尚未把它改成只能经此网关调用，也没有证明它无法绕过。
- 网络拒绝只测试了 Node `net.connect` 回环；未审计 native/OS 逃逸、未评估权限模型 CVE、未测所有 API/协议。
- 没有沙盘保真、自主构造、孙 Agent、大规模准确率或成本优势结论。

## 5. 成本快照

`rel_metrics` 2026-12-26T02:54:26Z（5 turns）累计 **37,915,873 token**（billedInput 37,700,693，output 215,180，cacheRead 37,552,384，占 99.6066%）。相对上一快照 28,522,776 增加 **9,393,097 total**、`30,445 output`、`9,349,632 cacheRead`，总量为 `1.3293×`。运行时边界耗时仅约 **444 ms**，但整轮仍在大量消耗 token；[COST-LEDGER.md](../COST-LEDGER.md) 已加第四行。下一步应把此受限读取器封装为子 Agent 的唯一证据入口，并优先用更紧预算减少父侧重复上下文。
