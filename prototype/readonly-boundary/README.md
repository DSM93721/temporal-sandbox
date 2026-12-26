# ReadOnly Boundary 微原型（PILOT-004 / TS-41 最小步）

Node 权限模型强制的只读、禁网证据读取器。把“请只读这个文件”的提示词要求，推进为运行时真实拒绝未授权文件读写与执行能力。

- 预注册：[../../experiments/PILOT-004-readonly-boundary.md](../../experiments/PILOT-004-readonly-boundary.md)
- 结果：[../../experiments/PILOT-004-RESULTS.md](../../experiments/PILOT-004-RESULTS.md)
- 最终证据：[evidence/boundary-evidence.json](evidence/boundary-evidence.json)
- 初判原始文件：[evidence/boundary-evidence-initial.json](evidence/boundary-evidence-initial.json)

## 文件与作用

| 文件 | 作用 |
|---|---|
| `probe-readonly.mjs` | 在 `--permission --allow-fs-read=<bundle>` 下运行；先正常解析 bundle，再故意尝试读答案键/LAB、列目录、写文件、起子进程、worker、原生扩展与回环网络，仅记录错误码 |
| `run-boundary-test.mjs` | 可信 harness：用最小 env 启动受限 probe，检查授权读成功、各越权失败、写目标前后不存在，并用 fresh 最小 env 控制进程判断自动系统键；写证据 |
| `evidence/boundary-evidence.json` | 最终通过证据（hash `814d88d5…`） |
| `evidence/boundary-evidence-initial.json` | 初次运行的原始自动判定（hash `427de8b3…`）；P3/P5 因 harness 分类过窄误标 false，保留以示透明 |

## 复现

```powershell
node research-temporal-sandbox/prototype/readonly-boundary/run-boundary-test.mjs
```

最终输出应为 `overall: true`，退出码 0；主进程只打印短 JSON。核心权限旗标只有 `--permission --allow-fs-read=<bundle.json>`，不传写、子进程、worker、addon、FFI、WASI、net 许可。

## 边界

强制的是**这个 Node 读取进程**：读答案键/LAB/列目录/写盘/子进程/worker 均 `ERR_ACCESS_DENIED`，原生扩展 `ERR_DLOPEN_DISABLED`，Node 网络 `ERR_ACCESS_DENIED`。它仍是同 Windows 用户下的进程，不是 VM/独立账户隔离；尚未将这个网关强加给拥有独立工具的 LLM 子 Agent。不要把它写成完整安全隔离。
