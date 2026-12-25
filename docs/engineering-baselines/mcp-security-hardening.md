# MCP-02：MCP 风险审批修复与权限回归 eval

> 日期：2026-12-22　｜　任务：MCP-02　｜　审计：[MCP-01 审计](../engineering-audits/mcp-risk-authorization-audit.md)　｜　环境：Linux x64，Node v24.24.0，Vitest 3.2.7

## 1. Lead 决策与结果

- **远程风险自报不可信**：不采用 MCP 服务器提供的 `readOnlyHint` 降低风险；所有 `mcp__server__tool` 统一按 **destructive** 审批。`all` 与 `high-risk` 下需要用户批准（除非已有 grant）；`auto` 是用户显式选择的无审批模式。畸形 MCP 名称也 fail-safe 为 destructive，不抛错。
- **执行层强制点**：MCP 技能只有在主进程 Agent 审批流程为该次 runtime 登记批准后才允许执行。未包含在有效批准集合中的调用（直接调用 `executeSkill`、`skills-execute` IPC、本机 MCP Server `custom_tools`、CLI 等未经 Agent 审批的 runtime）在执行层返回失败，不触达 `callMcpTool` 或远程服务。
- **“本会话允许”语义纠正**：主进程实际只在当前一次 `chatStream` 运行内记住授权。UI 文案改为“本次运行允许”/“已允许（本次运行）”，下一次运行重新审批；不再声称跨请求会话级授权。
- **测试/eval**：`agentEval` 固定场景从 8 个扩展为 12 个，新增 MCP 拒绝、审批超时、已有 grant 与结果提示注入场景；新增/扩展风险矩阵、执行层守卫、主进程审批作用域与连接禁用测试。所有测试使用 mock/本地 fixture，不需要真实 MCP 服务、账号或生产凭据。

## 2. 风险 × 策略矩阵（修复前/后）

| MCP 工具/策略 | 修复前 | 修复后 |
| --- | --- | --- |
| 声称只读的 MCP 工具 | 仍分类为 `write`；`all` 询问，`high-risk`/`auto` 不询问 | 分类为 `destructive`；`all`/`high-risk` 询问，`auto` 显式放行 |
| MCP 写入工具 | `write`；`high-risk`/`auto` 不询问 | `destructive`；`all`/`high-risk` 询问，`auto` 显式放行 |
| MCP 破坏性工具 | 无法识别，一律 `write`；`high-risk` 直接放行 | `destructive`；`all`/`high-risk` 询问，`auto` 显式放行 |
| 已有 `mcp:server:tool` grant | Agent 审批路径可通过 `isToolAllowed` 免弹窗 | 同左；仍只在主进程 Agent 审批决定后登记本次执行信号 |
| 用户 allow_once / allow_session / allow_always | allow_once 有效；session 实际为本次运行；always 写 `ai.agent.mcp_tool_grants` | 语义不变，UI 与测试明确 run-scoped；正常 Agent 路径有效 |
| 未批准的新 MCP 名称（含被批准 runtime 内的另一工具） | Agent 会按策略判断；直接执行层无守卫 | 即使 runtime 有其它 MCP 工具的批准，不同工具名仍被拒绝 |
| 直接 `skills-execute` / `custom_tools` 调 MCP | 可绕过审批直达 `callMcpTool` | `executeSkill` 执行层拒绝，需主进程 Agent 审批信号 |
| `auto` 模式 | 不询问 | 显式不询问（by design；测试固定该例外，避免误称所有模式都审批） |

## 3. 实现

- `toolPolicy.ts`：MCP 工具按 `destructive` 返回；使用 `parseMcpToolName` 解析，正常 key 保持 `mcp:server:tool`，畸形名称使用 `mcp:invalid:<suffix>` fail-safe。
- `mcpExecution.ts`（新增）：以 `WeakMap<runtime, Set<toolName>>` 保存“审批通过且允许执行的工具名”。不把批准字段放在可被请求参数/技能参数伪造的普通对象属性上；批准只覆盖具体工具名，不给同一 runtime 的其它 MCP 工具授权。
- `chatTools.ts`：`requestToolApproval` 在策略放行、已有 grant、用户批准三条 approved 路径登记该 runtime 的 MCP 工具；拒绝、超时、取消、无审批通道均不登记。
- `skills/execution.ts`：在 MCP 分支最前检查批准信号，无信号时写告警并返回失败；不调用 `callMcpTool`；不改变普通技能执行和 Agent 审批策略。
- `McpSettingsPanel.vue`：MCP 工具列表不再展示服务端“只读”标签，统一显示“按破坏性操作处理”；`ChatApprovalCard.vue` 将“本会话允许”改为“本次运行允许”，并同步中英文状态文案。
- `ai.agent.mcp_tool_grants` 的存储/归一化、`ai.agent.tool_grants` 排除 MCP、最多 200 项等既有契约保持不变；未新增 IPC channel/event，未改数据库 schema 或 retention。

## 4. 测试与验证

新增 3 个 spec 文件、净增约 24 个用例，并扩展已有测试：

- **风险矩阵**：`toolPolicy.spec.ts` 覆盖 MCP 的 read/write/destructive 名称、恶意/合法 `readOnlyHint` 忽略、`all/high-risk/auto` 策略和畸形名称；`aiBehavior.spec.ts` 覆盖 grant trim/去重/非法格式/200 上限及 `tool_grants` 排除。
- **Agent eval（12 场景）**：`agentEval.spec.ts` 更新 MCP 审批为 destructive，新增 MCP 审批拒绝、审批超时、已有 grant 放行与 MCP 结果提示注入；断言主进程不执行被拒绝工具、`tool_end.denied`、摘要限制、不可信包装与注入告警。
- **审批作用域**：新增 `src/main/ipc/handlers/chatApproval.spec.ts`，注册真实聊天 IPC handler 并 mock 引擎/配置，覆盖 allow_session 只对当前 run 生效、下一次 run 失效、allow_always 写入 `mcp_tool_grants`、120s 审批超时（fake timers）与取消结算为 `cancelled`。
- **执行层**：新增 `src/main/services/agent/mcpApproval.spec.ts` 与扩展 `skillsService.spec.ts`，覆盖审批→runtime 信号、拒绝/超时/无审批通道不授予、high-risk/auto/已有 grant 路径、直接 executeSkill/`{ runChat }` runtime/伪造字段均拒绝、批准后只允许具体工具；子代理测试断言 MCP 不进入其工具列表。
- **连接禁用/失败**：新增 `src/main/services/extensions/mcp/manager.spec.ts`，使用 mock client/audit 验证初始禁用无工具、运行中 reload 禁用后旧工具调用失败且不触达旧 client/不写成功审计、调用失败写入 error 审计；不触碰工作区 `.tmp-mcp-test`。
- 定向验证：18 个相关 spec 文件 / 230 用例通过；`tests/projectStructure.spec.ts` 14 例；`npm run typecheck`、改动文件 Prettier/ESLint 通过。最终合并全量测试计数见 [执行任务清单](../engineering-execution-plan.md)；本任务未单独运行全量 e2e/真实 MCP 服务/网络。
- 合并全量复跑发现既有 `tests/mcp.spec.ts` afterEach 未等待 `clearMcpAuditLog()` 写队列落盘就删除 `.tmp-mcp-test/mcp`，偶发 ENOTEMPTY；已改为 `await clearMcpAuditLog()` 后再删除，复跑稳定通过且不改变生产逻辑。当前全量为 **337 文件 / 2279 用例**（含 DX-01 与 LIFE-03）。

## 5. 保留边界与后续

- `allow_session` 仍不是跨聊天请求的持久 grant；本轮只纠正文案和行为测试，不实现会话级存储/撤销协议。
- 常驻 `mcp_tool_grants` 仍按 `mcp:server:tool` 名称全局保存，不绑定连接器 URL/command/参数或配置指纹，也不在连接器修改/删除/重命名时自动清理；后台/计划任务继续读取。需要独立的产品/安全设计。
- 计划任务的 `approvalPolicy` 独立于聊天全局策略（含 `high-risk`/`auto`）；本轮未改其策略语义，但 MCP 工具现已按 destructive 受 `high-risk` 拦截。
- 已发出的 MCP 请求仍不随聊天停止/审批取消而中止；审批等待侧的取消/超时已覆盖，远程调用的取消/中断（AbortSignal/`notifications/cancelled`）留待协议设计。
- MCP 工具描述/schema 仍来自外部服务并被用于工具目录/定义；结果侧的不可信包装与注入检测已由 eval 覆盖，但描述注入没有完整防护，仍是残留风险。
- 邮件模板功能的显式“发送/保存草稿”按钮会直接调用匹配到的邮件 MCP 工具（不经过 Agent 风险分类/审批），它是用户主动功能操作而非模型工具调用；本轮未改变该行为，需在后续产品安全决策中明确是否纳入审批。
- 审计关联字段（requestId/runId/审批结果）未扩展；`runTrace` 与 MCP 客户端审计仍是两套记录。直接执行层的拒绝只写日志/失败响应，不进入 MCP 客户端调用审计。
- 未对真实 MCP server/外部网络/UI 审批卡片做端到端验证；`skills-execute` 与 MCP Server `custom_tools` 通过同一 `executeSkill` 守卫做了单元级模拟，未做 handler 级集成测试。
