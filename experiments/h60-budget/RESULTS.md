# H60b 父子 token 硬预算闸（实现 + 验证）

> **结果：预算闸代码路径已实现并验证；未在当前桌面会话热启用。** `budgetGuard` 在已配置时，若 `agent:cost` 的 session telemetry 不可读，过去会 fail-open；现已改为 **fail-closed**，直接拒绝新的 `subagent` / `workflow` 派活并给出 `budget measurement unavailable`。在有权限读取当前会话日志时，`SOP_ALLOW_SESSIONS=1` + 小预算测试得到真实超限拒绝。

- 代码修改：`dsh-superop/lib/index.js` guard catch 返回 denial 字符串，不再吞异常；版本 `dsh-superop/package.json` → **0.15.1**；CHANGELOG 新增 0.15.1。新测试 `test/guard-failclosed-check.mjs`。
- 测试结果（均 exit 0）：
  - `guard-failclosed-check`：未设 `SOP_ALLOW_SESSIONS` 时，`subagent` 与 `workflow` 均被拒（`budget measurement unavailable`），`sop` 不受影响。
  - `guard-check`（真实当前会话、`SOP_ALLOW_SESSIONS=1`、小预算）：`subagent` 超预算被拒，其他工具不受影响。
  - 实际 denial（当前会话、`tokens=1`、includeParent）：`sop budget gate: subagent denied — tokens 110990525/1; raise/clear SOP_BUDGET_TOKENS / SOP_BUDGET_MS (or config.budgetGuard) to continue`。
  - `contract.mjs` **18/18** pass；`node --check lib/index.js` 通过。
- 生效范围/边界：**当前已运行的桌面 Host 不会自动改**；新会话需要在启动 Host 前设 `SOP_ALLOW_SESSIONS=1`，并选择 `SOP_BUDGET_TOKENS` / `SOP_BUDGET_MS`（或 profile 的 `tool-superop.config.budgetGuard`，可设 `includeParent:true`）后才注册硬闸。第一次派活仍可能超限（只能挡“已超支后的下一次”）；无目标预算值未擅自写入用户 profile。当前会话未启用此闸，因此不能把当前会话当“已被硬闸限制”的证明。
- 证据：`guard-failclosed.log` SHA256 `080bf5ee…`；`guard-check.log` SHA256 `c1125e45…`；`contract.log` SHA256 `be895d56…`；`denial.txt` SHA256 `476ce7bd…`；`lib/index.js` SHA256 `bc36e9f3…`；`package.json` SHA256 `0c009adb…`；见 `experiments/h60-budget/`。`dsh-superop` 0.15.1 是本地改动，**尚未上传 GitHub**。
