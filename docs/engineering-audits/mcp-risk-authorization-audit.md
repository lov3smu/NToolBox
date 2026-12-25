# MCP 工具风险、审批与强制边界审计（MCP-01）

- 审计日期：2026-12-22（CST）
- 仓库：`/home/lov3smu/projects/NToolBox`
- 基线：分支 `develop`，`a3eb04f`；工作区已有大量未提交改动（本次开始时 168 项状态条目），本审计未回滚、未覆盖任何既有文件
- 环境：Linux 7.0.0-48-generic x86_64（本机 Linux x64），Node v24.24.0，npm 11.21.3
- 证据级别：静态源码核对 + 定向单元/集成测试（本地 fixture，无真实 MCP 服务、无外部网络、无真实凭据、未启动 Electron UI、未运行全量测试）
- 约束遵守：本审计只新增本文件；未修改生产代码、测试、`package.json`、`plan`/roadmap/`README`/`AGENTS`/规则文件；未触碰 `.tmp-mcp-test`、5173 开发实例、mysql57/redis 容器或真实用户数据；未 commit/reset/stash/revert
- 用途：MCP-01 审计交付，供 MCP-02 后续补测试/修复决策；本阶段不实施 MCP-02
>
> 后续：MCP-02 已完成 P0 方向整改（远程 MCP 统一按 destructive、执行层审批信号、本次运行文案与 12 场景 eval/回归测试），结果、已关闭缺口与保留边界见 [MCP-02 报告](../engineering-baselines/mcp-security-hardening.md)；本文件保留审计时点数据。

> 结论先行：**模型驱动的聊天/流式 Agent 路径中，MCP 工具的审批发生在主进程，且默认（`all`）会拦截底层的 MCP 调用；但风险分级把全部 MCP 工具一律判为 `write`，导致 `high-risk` 与 `auto` 两档都无需审批就能执行实际为写入甚至破坏性的远程工具，`readOnlyHint` 完全未参与判定。更关键的是，审批只在 `src/main/services/agent/chat.ts` 的 Agent 循环内执行，MCP 执行层 (`executeSkill`/`callMcpTool`) 本身没有策略检查；`skills-execute` IPC 可以绕过审批直接调用 MCP 工具。会话级/常驻授权存在，但“本会话允许”实际只在单次 `chatStream` 运行内有效；常驻授权按 `mcp:server:tool` 名称全局持久化，跨会话、跨工作区并作用于后台任务，且不绑定连接器配置或参数，撤销只影响后续运行。**

## 1. 结论摘要

1. **最重要的安全结论（高风险）**：`src/main/services/agent/toolPolicy.ts:69-75` 对所有 `mcp__*` 工具无条件返回 `write`，不读取 MCP 工具声明的 `annotations.readOnlyHint`，也不区分工具语义。`needsApprovalForPolicy` 在 `high-risk` 下只拦截 `destructive`（`src/shared/aiBehavior.ts:31-36`），因此 **`high-risk` 模式下所有 MCP 写入/破坏性工具都不会弹审批**；`auto` 模式下按设计全部不审批。这是当前最直接的权限绕过，不是 UI 问题，而是判定语义缺口。
2. **只读被误判、只读/写入/破坏性不可区分**：所有 MCP 工具在 `all` 下统一需要审批（安全但打扰），而在 `high-risk` 下写入也无需审批。MCP 服务器返回的 `readOnlyHint` 只在设置页展示（`src/main/services/extensions/mcp/tools.ts:19-26`、`manager.ts:246-251`），未进入风险分类。
3. **主进程强制点只覆盖 Agent 循环，不覆盖执行入口**：审批在 `src/main/services/agent/chatTools.ts:183-225`，只被 `src/main/services/agent/chat.ts:675-683` 调用。`skills-execute` IPC 直接 `executeSkill`（`src/main/ipc/handlers/extensions.ts:115-117`），而 MCP 名称在 `src/main/services/extensions/skills/execution.ts:28-31` 最先短路到 `callMcpTool`，不读取审批策略、不校验 `disabled_skills`/模块可用性。这意味着受信渲染层（应用自身页面、插件模块动作入口）可以触发不经审批的 MCP 调用；模型自身通常通过聊天路径触发，无法直接调用该 IPC，但“审批在 main 强制执行”的结论不能扩大到所有入口。
4. **连接禁用本身有主进程兜底**：禁用的连接器在 `manager._reload` 中只登记 `status: 'disabled'`、无 client、无 tools（`src/main/services/extensions/mcp/manager.ts:29-49`），`toolIndex` 只索引 `ready` 条目（`manager.ts:137-144`），`callTool` 查不到工具即失败（`manager.ts:165-178`）。禁用后即使模型持有上一轮的定义，也无法调用。测试覆盖了禁用连接器不注册工具（`tests/mcp.spec.ts:114-118`）。缺口是“运行中禁用后旧工具调用”没有单独断言。
5. **授权能力存在，但范围比名字更宽/更窄**：
   - `allow_once`：已实现，真实可用；不持久化。
   - `allow_session`（UI「本会话允许」）：已实现，但 `sessionGrantedKeys` 在每次 `chatStream` handler 调用内新建（`src/main/ipc/handlers/chat.ts:95,122-124`），实际是“本次运行允许”，不是聊天会话级；一次运行内的后续同类调用免审批，下一次发送消息重新询问。
   - `allow_always`（UI「总是允许」）：已实现，真实可用；MCP 授权写入 `config.ai.agent.mcp_tool_grants`（`src/main/ipc/handlers/chat.ts:125-132`），`normalizeMcpToolGrants` 只保留 `^mcp:[^:]+:.+$`，上限 200（`src/shared/aiBehavior.ts:114-128`）。授权键只有 `mcp:server:tool`，不绑定工作区、参数、URL/命令或配置指纹，跨会话、跨工作区、重启后仍生效；后台 Agent 任务也读取并使用它（`src/main/services/automation/agentTasks.ts:136-145`）。撤销入口在 设置 → 助手（`src/renderer/src/views/settings/panels/AssistantPanel.vue:470-490`），撤销对下一次运行生效，已在运行的请求持有启动时快照。
6. **自动化/计划任务**：`executeAgentTask` 调 `chatStream` 时不传 `requestApproval`（`agentTasks.ts:151-170`），后台需要审批的操作会因“缺少审批通道”被拒绝并计入 `denied`（`chatTools.ts:200-202`、`agentTasks.ts:174-203`）。但任务可自行携带 `approvalPolicy`（默认 `all`，`src/shared/taskSchedule.ts:307`，创建 UI 可选三档，`src/renderer/src/views/scheduled-tasks/index.vue:203-206,356-358,395`）：选 `high-risk`/`auto` 后 MCP 写入/破坏性工具会直接执行；持有 `mcp_tool_grants` 时即使 `all` 也会放行。任务级策略不受 `sanitizeChatOptions` 的“渲染层不能放宽全局策略”约束（该约束只作用于聊天 IPC，`src/main/services/agent/chatOptions.ts:42-47`）。
7. **审计记录可用但不完整**：MCP 客户端审计写入数据目录 `mcp/audit.jsonl`，字段为 `time/server/tool/status/durationMs/args/error`，`args` 只记录参数键名（最多 20 个），不记录取值，文件 0600、最多 500 条（`src/main/services/extensions/mcpAudit.ts:7-38,82-121`）。工具调用成功/失败/超时都会记录；但“工具不存在/连接器未连接/审批被拒/工具未加载”在到达 `manager.callTool` 前或调用前就结束，不会写入 MCP 审计。`runTrace` 另记工具步骤、审批结果、`untrusted`、`injectionSuspected` 等（`src/main/services/agent/chat.ts:833-851`），但 MCP 审计与运行轨迹之间没有可关联的 requestId/approval 记录。
8. **超时/取消**：MCP 请求超时 30s（`REQUEST_TIMEOUT`），工具调用超时 120s（`CALL_TIMEOUT`），审批等待超时 120s（`APPROVAL_TIMEOUT_MS`，`src/main/ipc/handlers/chat.ts:50`）。停止聊天只会结算待审批项并置取消标记（`src/main/ipc/handlers/chat.ts:242-260`），**不会取消已经发出的 MCP 工具请求**；MCP 客户端没有 `AbortSignal`/`notifications/cancelled` 通路，`skillsExecute` 使用的 MCP 分支也不经过技能 120s `withTimeout` 包装。超时或断开后客户端会清理 pending，但远程副作用可能仍已发生。
9. **提示注入**：MCP 工具结果被标记为不可信并加上数据边界后回填（`src/main/services/agent/promptSafety.ts:26-51`、`src/main/services/agent/chat.ts:822-830`），并用正则检测常见注入标记、生成警告反思。**工具定义中的 MCP `description`/`schema` 没有按不可信内容处理**（`src/main/services/extensions/mcp/tools.ts:31-43` 直接拼入发送给模型的函数定义）；`tool-search` 还会把 MCP 描述作为工具结果返回，而 `tool-search` 本身不在不可信工具集合中（`promptSafety.ts:1-13`）。这构成描述文本进入“可信上下文”的缺口，现有测试未覆盖恶意工具描述。
10. **测试现状**：相关定向测试全部通过，但覆盖集中在名称/配置/连接/审计/不可信标记；**没有**覆盖 MCP 的 `high-risk`/`auto` 策略矩阵、MCP 专用的 `requestApproval` 拒绝/超时、`allow_session` 与常驻授权的作用域、连接器运行中禁用、MCP 调用超时/取消、自动化中的 MCP 审批、恶意工具描述注入、`skills-execute` 绕过或本机 MCP Server 将自定义工具映射到 MCP 客户端工具。现有 `agentEval` 有 1 个 `mcp-write` 场景，只走“允许”分支，且只断言 `risk: 'write'` 和结果标记为不可信。

## 2. 范围、方法与限制

### 2.1 范围

- MCP 客户端连接配置、传输、启用/禁用、工具注册/暴露/过滤。
- MCP 工具命名与解析，进入 AI Agent 上下文、子代理、自动化/计划任务、`skills-execute` IPC、本机 MCP Server 自定义工具的路径。
- `classifyToolRisk` / `needsApproval` / `needsApprovalForPolicy` 的真实判定，审批弹窗与三种 grant 的生命周期、存储、范围、撤销。
- 主进程强制点、可绕过路径、连接禁用防护。
- MCP 审计、超时/取消/断开/重连、提示注入/不可信内容处理。
- 现有测试与 eval 覆盖、MCP-02 建议。

不包含：真实 MCP 服务的端到端网络互通、UI 截图/隔离 Electron 实例、全量回归、MCP 市场/远程注册表的完整安全评估、真实凭据轮换验证。

### 2.2 方法

1. 只读核对规则文件：`AGENTS.md`、`.agents/rules/ai-agent.md`、`extensions.md`、`testing.md`、`ipc-tools.md`、`.agents/constraints.md`，以及 `tests/AGENTS.md`、`src/main/skills/AGENTS.md`。
2. 逐文件阅读 MCP/Agent/IPC/自动化/评估源码与现有测试；重点追踪“工具定义生成 → 模型可见 → 风险分类 → 审批 → 执行 → 审计/轨迹”的完整链路。
3. 静态检索审批、grant、MCP、timeout、injection 的调用点与测试断言，区分“代码已实现”“真实可用”“仅 UI/仅主进程/未实现”。
4. 仅运行与 MCP 风险/审批直接相关的既有定向测试；`tests/mcp.spec.ts` 在 `/tmp` 的隔离副本中运行，避免触碰工作区 `.tmp-mcp-test`（该目录在本机为既有内容，审计前后元数据未变化）。
5. 未启动 Electron、未运行开发实例、未连接真实数据库/Redis 容器、未执行真实 MCP server 或外部网络请求；未运行全量 `npm run test`。

### 2.3 已运行验证与结果

| 命令（均无改动仓库源码） | 结果 |
| --- | --- |
| `npx vitest run src/main/services/agent/toolPolicy.spec.ts src/main/services/agent/chatTools.spec.ts src/main/services/agent/toolCatalog.spec.ts src/main/services/agent/promptSafety.spec.ts src/main/services/agent/agentLoop.spec.ts src/main/services/extensions/mcpAudit.spec.ts src/shared/aiBehavior.spec.ts src/shared/aiLocal.spec.ts src/main/services/automation/agentTasks.spec.ts src/main/services/config/configValidation.spec.ts` | **10 files / 152 tests 全通过**（1.98s） |
| `npx vitest run src/shared/agentEval.spec.ts` | **1 file / 8 tests 全通过**（含 `mcp-write` 场景） |
| `npx vitest run src/shared/mcpServer.spec.ts` | **1 file / 14 tests 全通过**（本机 MCP Server 网关权限/审计/限流/生命周期） |
| 在 `/tmp/ntb-mcp01-run-*` 隔离目录中复制 `tests/mcp.spec.ts`、`tests/setup.ts` 与 `tests/fixtures/mcp*.ts`，符号链接 `src`/`node_modules`，以 `$$ROOT/node_modules/.bin/vitest run --root $TMP --config ...` 运行 | **1 file / 18 tests 全通过**；临时目录已在结束后删除，未触碰工作区 `.tmp-mcp-test` |

未运行：`npm run typecheck`、`npm run lint:check`、全量 `npm run test`、`npm run eval` 的 npm 包装命令（等价套件已直接运行）、任何 Electron/CDP 验证。以上限制会降低“全仓回归已通过”的保证，但不影响本报告引用的静态事实与定向测试事实。

### 2.4 行号与证据口径

- 行号基于当前工作区快照（含大量用户未提交改动），后续改动可能导致偏移。
- “已实现”表示当前源码存在对应逻辑；“真实可用”表示在既有代码路径上可实际触发；“仅 UI”表示只有界面/展示，没有主进程执行或权限效果；“仅主进程”表示无 UI 暴露或只有后端校验；“未实现”表示代码中不存在该能力。
- 本报告只声明已阅读/运行验证的内容，不把设计意图当成已有能力。

## 3. MCP 接入、暴露与生命周期

### 3.1 命名与解析

- MCP 工具前缀为 `mcp__`；服务名只允许 `^[a-z0-9][a-z0-9-]{0,31}$`（不允许下划线，保证可用第一个 `__` 切分服务名与工具名）。见 `src/shared/mcp.ts:1-4`。
- `buildMcpToolName(server, tool)` 会把服务名清洗为小写/连字符、工具名中的非 `[A-Za-z0-9_-]` 替换为 `_`，生成 `mcp__<server>__<tool>` 并限制长度；`parseMcpToolName` 对不以 `mcp__` 开头、缺少分隔或尾部为空的名称返回 `null`。见 `src/shared/mcp.ts:23-48`。
- `isMcpToolName` 仅做前缀判断（`src/shared/mcp.ts:23-25`），而风险分类使用 `startsWith('mcp__')` 自行解析（`src/main/services/agent/toolPolicy.ts:69-74`），两处解析并不共享函数；畸形名称也会按 `write` 处理（fail-safe 到审批，但 key 可能是 `mcp:<rest>:...`）。测试覆盖了正常名称的生成/解析（`tests/mcp.spec.ts:129-136`），未覆盖畸形名称的风险 key。
- 工具名在同一连接器内按完整名称去重（`src/main/services/extensions/mcp/tools.ts:3-11`）；不同连接器通过服务名隔离。服务/工具名在发送给模型、日志、配置中的规范化规则见 `tools.ts:31-43`。

### 3.2 连接配置与规范化

- 连接器配置位于 `config.extensions.mcp_servers`，最大 16 个；stdio 需要 `command`，HTTP/SSE 需要合法 `http(s)` URL；`args` 最多 64 个，`env` 最多 32 项，`headers` 最多 16 项，URL 最长 2048，拒绝 NUL/CR/LF 与非法头名；`enabled` 默认 `true`（`src/shared/mcp.ts:8-13,77-185`）。
- 传输支持 `stdio | http | sse`，`streamable-http`/`streamable_http` 归一化为 `http`，`http-sse` 归一化为 `sse`（`src/shared/mcp.ts:15-21`）。
- 配置校验重复执行规范化并拒绝重复服务名（`src/main/services/config/configValidation.ts:693-707`）；秘密字段（`env`/`headers`）走统一脱敏/恢复路径（`src/main/services/config/config.ts:767,797,897-900`，`src/shared/secrets.ts` 的 MCP 相关函数）。本次未对真实凭据做验证。
- 配置保存后由 App IPC 的 `notifyConfigSaved` 触发 `reloadMcpFromConfig()`，应用启动时执行 `initMcp()`（`src/main/ipc/handlers/app.ts:115-138`、`src/main/index.ts:203`）；MCP 设置面板保存、重载、测试入口见 `src/renderer/src/views/settings/components/McpSettingsPanel/McpSettingsPanel.vue:242-273,301-344` 与 `src/main/ipc/handlers/extensions.ts:203-222`。
- 插件也向 `extensions.mcp_servers` 写入连接器，插件禁用/更新/回滚会通过 `connectorStates` 恢复连接器启停状态并触发重载（`src/main/services/extensions/plugins.ts:119,170,377-419,502,571-590,643`）。这意味着“连接器启用状态”的唯一事实源仍是 `extensions.mcp_servers[].enabled`，插件禁用不是独立的 MCP 权限层。

### 3.3 连接生命周期、禁用与错误隔离

- `McpManager.reload` 先 `_stopAll()` 停掉并清空所有旧条目/工具索引，再启动所有 `enabled` 服务；禁用服务只登记 `status: 'disabled'`、`tools: []`、`client: null`（`src/main/services/extensions/mcp/manager.ts:19-49`）。`_stopAll` 会清理重连定时器、停止客户端、清空 entries 与 toolIndex（`manager.ts:255-266`）。
- 启动失败只影响单个服务：catch 中清空该服务 client/tools、关闭客户端、写 `error` 状态并重新索引，其他服务继续启动（`manager.ts:66-97`）；测试验证单服务失败不影响其他服务与启动失败的 stderr 提示（`tests/mcp.spec.ts:88-112`）。
- 运行中断线：客户端 `_notifyTransportLoss` 标记 closed、拒绝全部 pending、触发 `onToolsChanged`/`onExit`（`src/main/services/extensions/mcp/client.ts:352-360`）；manager 的 `_handleUnexpectedExit` 清空工具并重新索引，若启用则按最多 3 次、2s 指数退避重连（`manager.ts:100-135`、`constants.ts:8-9`）。重连期间 `toolIndex` 不包含该服务的工具，调用会快速失败为“不可用/未连接”（`manager.ts:165-178`）。
- 工具列表动态刷新由 `notifications/tools/list_changed` 触发（`client.ts:433-435`），manager 重新拉取 `tools/list` 并重建索引（`manager.ts:137-153`）。未看到变化事件去重/节流或对刷新时长的额外约束；这是后续压力测试点，不影响当前审批结论。
- stdio 连接器由主进程 `spawn` 启动用户配置的任意本地命令，直接继承并合并环境变量，不经技能沙箱；这是 MCP 产品能力本身（`src/main/services/extensions/mcp/stdio.ts:70-115`）。HTTP/SSE 请求走 `netFetch`，代理与自定义 headers 生效（`src/main/services/extensions/mcp/client.ts:280-285`）。本审计不把“本地命令执行”当作绕过，但它是安装/启用连接器时的信任边界，应由用户显式配置。

### 3.4 工具列表暴露、过滤与注册

- 只有 `status === 'ready'` 的连接器的工具进入 `toolIndex`（`manager.ts:137-144`）；`getToolDefinitions()` 将这些工具转为 function 定义，`getSkill()` 返回对应 MCP 工具描述（`manager.ts:155-163`、`tools.ts:31-53`）。
- 技能列表 `getToolDefinitions()` 返回“启用的普通技能定义 + MCP 工具定义”（`src/main/services/extensions/skills/listing.ts:45-66`）。`getSkill(name)` 先查普通技能，再对 `mcp__` 名称回退到 MCP 工具（`listing.ts:45-47`）。
- Agent 取工具时先按 `config.ai.agent.tool_allowlist` 过滤（非空时只保留列出的名称），再经本地策略过滤（`src/main/services/agent/chatTools.ts:41-52`）。因此把 MCP 工具写进 allowlist 可保留；非空 allowlist 未包含的 MCP 工具不会进入本轮定义。
- `ai.local.pure_mode` 会阻断所有 `mcp__*`（`src/shared/aiLocal.ts:57-63`），且 Agent 执行入口再次用 `localPolicyDenial` 拒绝（`chatTools.ts:54-61,142-149`）。`local.block_tools`/`allow_tools` 仅在纯本地模式或本地 provider 场景下生效（`aiLocal.ts:80-87`）；普通云端 provider 下这些列表不构成 MCP 拒绝层。
- `extensions.disabled_skills` 不会阻断 MCP：`executeSkill` 在检查 `disabled_skills`/模块可用性之前就对 `mcp__` 名称短路（`src/main/services/extensions/skills/execution.ts:27-47`）。MCP 的禁用控制只有连接器 `enabled`、`tool_allowlist`、本地策略或子代理白名单，不存在按 MCP 工具的独立 block 列表。
- `readOnlyHint` 只被保存为 `readOnly` 并对设置页状态可见（`tools.ts:25`、`manager.ts:246-251`），未进入风险分类、审批策略、子代理筛选或工具目录。

### 3.5 进入 Agent 上下文

1. `chatStream` 准备上下文：`getAllToolDefinitions()` 返回技能 + MCP 定义，按 allowlist/本地策略过滤（`src/main/services/agent/chat.ts:222-234`、`chatTools.ts:41-52`）。
2. 工具加载模式默认 `core`：`createToolContext` 按 `CORE_TOOL_NAMES` 常驻核心工具，其他工具（包括 MCP）按需通过 tool-search 激活；`buildMcpHint` 把已连接服务名/工具数量加入提示，提示模型先 `tool-search`（`chatTools.ts:63-95,137-140`、`aiBehavior.ts:98-107`）。`all` 模式则每轮携带全部定义。
3. 工具目录只保留名称/描述/是否 MCP/服务名用于检索（`src/main/services/agent/toolCatalog.ts:12-33`）；`selectToolDefinitions` 每轮选核心工具 + active 额外工具（上限 12，受上下文预算修剪）（`toolCatalog.ts:73-106`）。
4. 模型直接调用未加载工具时，`executeToolCall` 先查找技能；若该工具在目录中则调用 `runtime.activateTools` 激活并返回 `promoted: true`，让下一轮重试（`chatTools.ts:159-163`，`src/main/services/agent/chat.ts:863-897`）。这就是“未加载工具自动晋升”路径，仍然要经过下一轮的风险分类与审批。
5. 子代理：`subagent` handler 使用固定只读白名单（`web-fetch/knowledge-search/db-query/db-schema/result-read/timestamp/toolbox`），并显式 `runChat` 传 `tools`（`src/main/skills/builtin/subagent/handler.ts:1-20,45-67`），没有 `tool-search`，MCP 不在白名单内。现有测试仅验证子代理选择只读工具与结果回填（`agentEval.spec.ts:310-328`、`subagent.spec.ts`），未专门断言 MCP 不在子代理工具集。

### 3.6 自动化/计划任务

- `executeAgentTask` 创建后台运行上下文，读取 `tool_grants` 与 `mcp_tool_grants` 组成 `isToolAllowed`（`src/main/services/automation/agentTasks.ts:122-146`），以任务自己的 `approvalPolicy`、`maxIterations`、`timeoutMinutes` 调用 `chatStream`，**未传入 `requestApproval`**（`agentTasks.ts:148-170`）。
- 无审批通道时，`requestToolApproval` 在需要审批且无 grant 时返回 `缺少审批通道，已拒绝该写操作`（`chatTools.ts:200-202`）。后台任务会把 `denied` 计入失败并给出“后台任务没有交互审批通道，N 次需要授权的操作已被拒绝”（`agentTasks.ts:174-203`）。
- 但 `approvalPolicy` 来自任务配置：`normalizeScheduledTask` 默认 `all`（`src/shared/taskSchedule.ts:307`），计划任务 UI 提供 `all/high-risk/auto` 三档（`src/renderer/src/views/scheduled-tasks/index.vue:356-358`），新建表单默认 `all`（`scheduled-tasks/index.vue:395`）。因此用户可以在任务上选择 `high-risk`/`auto`，此时 MCP 写入（及 `high-risk` 下的破坏性 MCP）无需交互审批即执行；常驻 MCP 授权则让 `all` 任务也自动放行。任务启动入口 `agent-task-start` 同样没有对任务级 `approvalPolicy` 施加全局策略上限（`agentTasks.ts:320-352`）。

### 3.7 其他执行入口

- `skills-execute` IPC：`handle(IPC_CHANNELS.skillsExecute, (_event, name, params) => executeSkill(name, params, { runChat: chat }))`（`src/main/ipc/handlers/extensions.ts:115-117`）；无审批参数、无策略检查。接收方仍是 `contextBridge` 暴露给受信渲染层的 API（IPC 发送者校验见 `src/main/ipc/trust.ts` 与 `moduleRuntime.ts`），不是外部网络入口。当前渲染层使用点为插件模块的声明式动作（`src/renderer/src/views/plugin-module/components/PluginModuleUi.vue:274`），该动作会先校验 `allowedSkills` 属于当前插件（同文件 `:260-276`），通常不会传入 MCP 名称；但 IPC 本身接受任意技能名，任何能执行应用渲染层代码的路径仍可调用。因此它是受信渲染层边界的绕过，而不是模型/外部网络可直接触发的入口。
- 本机 MCP Server（对 AI 客户端暴露本应用工具）：独立于 MCP 客户端连接器，默认关闭。`runTool` 对 `classifyToolRisk` 的非 `read` 工具先检查 `allow_write`，再对 `destructive` 检查 `allow_destructive`（`src/main/services/servers/mcpServer.ts:317-336`，开关归一化在 `src/shared/mcpServer.ts:382-397`）。它使用配置级开关，不弹出逐次用户审批；有 loopback/Host/Origin/Bearer token/速率限制（`mcpServer.ts:267-274,260-264,572-593,117-131,607-615`）。工具结果与审计支持 PII 脱敏（`mcpServer.ts:84-114`）。
- 本机 MCP Server 的 `custom_tools` 可将任意技能名映射为对外工具（`src/shared/mcpServer.ts:292-336`，`src/main/services/servers/mcpServer.ts:145-165`）；UI 下拉只列已安装技能，但配置文件/导入不校验技能存在性，也未阻止手工写入 `mcp__...` 名称。若如此配置且开启 `allow_write`，外部 AI 客户端可以通过网关调用 MCP 客户端工具（风险分类仍为 `write`，不弹用户审批）。这是跨两个 MCP 面的边界组合，应列入 MCP-02 测试/决策。
- `mcp-test` IPC 会按渲染层传入的配置启动并初始化一个临时 MCP 客户端（只列举工具，不调用 `tools/call`），随即停止；它不经过审批策略（`src/main/ipc/handlers/extensions.ts:212-216`、`src/main/services/extensions/mcp/index.ts:19-41`）。这属于配置测试能力，不直接执行工具，但会启动本地 stdio 命令并可能连接远程端点，需保持“来自受信渲染层、用户主动配置”的前提。

## 4. 风险分类、审批策略与授权

### 4.1 当前判定函数

- `classifyToolRisk`：MCP 分支在 `src/main/services/agent/toolPolicy.ts:69-75` 无条件返回：
  - `level: 'write'`
  - `key: mcp:${server}:${tool}`（server/tool 从名称切分，无名称时用原 tool 字符串）
  - `summary: 调用 MCP 工具 ${server}/${tool}`
- `needsApproval(level)` 仅对 `write`/`destructive` 返回 true（`toolPolicy.ts:218-220`）。
- `needsApprovalForPolicy(level, policy)`（`src/shared/aiBehavior.ts:31-36`）：

| 风险等级 | `all`（写操作前询问） | `high-risk`（仅高危操作询问） | `auto`（自动执行） |
| --- | --- | --- | --- |
| `read` | 不审批 | 不审批 | 不审批 |
| `write` | **审批** | **不审批** | **不审批** |
| `destructive` | **审批** | **审批** | **不审批** |

- MCP 工具当前一律落在 `write`，所以其真实策略矩阵是：`all` 审批；`high-risk` **不审批**；`auto` **不审批**。不存在任何 MCP 工具落入 `destructive`，因此 `high-risk` 对 MCP 起不到“仅高危操作询问”的保护作用。
- 审批请求的判定顺序（`src/main/services/agent/chatTools.ts:183-225`）：
  1. `localPolicyDenial`：纯本地模式/本地 provider 列表拒绝时直接拒绝，不弹审批；
  2. 若 `needsApprovalForPolicy` 为 false（含 `auto`，以及 `high-risk` 下的 `write` MCP 工具）→ 直接批准；
  3. 若 `runtime.isToolAllowed(policy.key)` 为 true → 直接批准并标记 `remembered`（仅当策略本应要求审批时才走到这里；`run-command` 始终逐次，不能被记住）；
  4. 否则必须有 `requestApproval`，否则拒绝（后台任务/非流式路径）；
  5. 需要弹审批时先 `buildToolPreview`（MCP 不在 preview 元数据中，返回 `null`，见 `toolPreview.ts:4-13`），再 `requestApproval`。
- `ALWAYS_APPROVAL_TOOLS` 只有 `run-command`（`chatTools.ts:26`）。MCP 工具只要命中 `isToolAllowed`（session 或 persistent）就可以跳过审批；MCP 不在“必须逐次确认”集合内。
- 非流式 `IPC_CHANNELS.chat` 直接 `chat(...)`，没有 `requestApproval`（`src/main/ipc/handlers/chat.ts:58-62`），需要审批的工具会被拒绝；这是一条拒绝路径而非绕过路径。

### 4.2 授权/拒绝机制盘点

| 机制 | 所在位置 | 对 MCP 的实际效果 | 状态 |
| --- | --- | --- | --- |
| 连接器 `enabled=false` | `extensions.mcp_servers[].enabled`，`manager.reload` | 不启动、不注册工具、调用失败 | 已实现，真实可用 |
| `ai.agent.tool_allowlist` | `chatTools.ts:47-50` | 列表非空且不含 MCP 名称时，MCP 定义不会进入聊天工具集 | 已实现；只影响暴露，不是执行层授权 |
| `ai.local.pure_mode` | `aiLocal.ts:57-63`、`chatTools.ts:54-61` | 过滤 MCP 定义并在执行前拒绝 | 已实现，有单元测试 |
| `ai.local.block_tools` / `allow_tools` | `aiLocal.ts:80-87` | 仅纯本地或本地 provider 模式下生效；普通云端下不拦截 MCP | 已实现，但作用域有限 |
| 子代理 `tools` 白名单 | `subagent/handler.ts:1-20` | MCP 不在白名单，子代理不携带 MCP 定义 | 已实现；测试未专门断言 MCP |
| `extensions.disabled_skills` | `execution.ts:27-47` | MCP 分支早于禁用检查，不适用 | 对 MCP 未实现/不生效 |
| 审批决定（deny/timeout/cancel） | `chatTools.ts:215-225`、`src/main/ipc/handlers/chat.ts:109-198` | 拒绝时 `executeToolCall` 不执行，`tool_end` 标记 denied，计入运行摘要 | 已实现；测试有通用拒绝，无 MCP 专用 |
| `allow_once` | `respondChatApproval` → `decision: allow_once` | 本次批准生效，不加入 grant 集合 | 已实现，真实可用 |
| `allow_session` | `src/main/ipc/handlers/chat.ts:95,122-124`；`isToolAllowed` → `src/main/ipc/handlers/chat.ts:213-214` | 仅本次 `chatStream` 运行内记住该 `policy.key`；下一次发送消息需重新审批 | 已实现，但范围是“本次运行”，不是会话 |
| `allow_always` | `src/main/ipc/handlers/chat.ts:125-138`；`normalizeMcpToolGrants` | MCP 授权写入 `ai.agent.mcp_tool_grants`，跨运行/会话/工作区/重启/后台任务；按名称不按参数 | 已实现，真实可用 |
| 拒绝/禁止 MCP 的独立列表 | 无 | 不存在按工具/服务/参数的 deny 列表 | 未实现（只有连接器禁用与过滤） |
| 按参数/工作区/配置指纹绑定 grant | 无 | 同一个 `mcp:server:tool` 对所有参数、所有工作区、同名连接器都生效 | 未实现 |
| 单次调用超时审批 | `src/main/ipc/handlers/chat.ts:50,150-152` | 审批超过 120s 自动拒绝，reason=timeout | 已实现；测试缺失 |
| 后台“无审批通道”拒绝 | `chatTools.ts:200-202`、`agentTasks.ts` | 需要审批且无 grant 时拒绝；但 `high-risk`/`auto`/grant 仍可执行 | 已实现；测试缺失 |

### 4.3 grant 的存储、范围与撤销细节

- **`allow_once`**：主进程 `settle({approved:true})`，不写 config，不加入 session/persistent 集合；下一次相同调用仍需审批（除非策略放行或已有 grant）。UI 按钮始终存在（`ChatApprovalCard.vue:83-92`）。
- **`allow_session`**：主进程 `settle({approved:true, session:true})` 后仅把 `request.key` 加入当前 `chatStream` handler 的 `sessionGrantedKeys`（`src/main/ipc/handlers/chat.ts:95,122-124`）。该 Set 在 handler 返回/异常 finally 后失效；没有会话持久化或 IPC 查询/撤销接口。因此 UI 的「本会话允许」（`ChatApprovalCard.vue:85-87`）实际应理解为“本次运行允许”。这是一个需要在 MCP-02 之前/期间确认的语义缺口。
- **`allow_always`**：仅当 `allowRemember !== false` 且 key 可持久化时，主进程把 `always:true` 的 MCP key 加入 `persistentMcpGrants` 并 `patchConfig({ ai: { agent: { mcp_tool_grants: [...] } } })`（`src/main/ipc/handlers/chat.ts:122-132`）。配置归一化只接受 `^mcp:[^:]+:.+$`，最多 200 项（`aiBehavior.ts:114-128`），校验重复与格式（`configValidation.ts:646-656`）。`respondChatApproval` 的 `allow_always` 分支见 `src/main/ipc/handlers/chat.ts:242-251`。
- 常驻授权在每次聊天运行开始时从 config 读取一次（`src/main/ipc/handlers/chat.ts:96`），后台任务每次创建上下文时读取（`agentTasks.ts:137-141`）。因此撤销（设置页删除 chip）不会影响已经运行中的请求，但下一次聊天/任务会生效。设置页的删除只是更新内存 ref，随后由自动保存写入配置（`AssistantPanel.vue:615-630`、`autosaveState.ts:360-361`），没有独立撤销事件或 IPC。
- `normalizeToolGrants` 明确排除 `mcp:` key（`aiBehavior.ts:152-166`），所以 MCP 授权只能存在于 `mcp_tool_grants`，不会混入普通 `tool_grants`；旧粗粒度授权不会被恢复。常驻授权没有过期时间、没有次数上限、没有工作区/服务器配置/会话维度。
- 连接器重命名/修改 URL/命令/参数、删除后重新添加同名连接器时，`mcp_tool_grants` 中旧名称不会被代码清理或校验；由于 key 仅由服务名+工具名组成，同名新连接器的同名工具会继承旧授权。这是“授权绑定不随配置身份变化”的风险点，建议在 MCP-02 决策是否在配置变更时失效或绑定配置指纹。

## 5. 主进程强制边界与绕过路径

### 5.1 聊天/流式 Agent 路径：审批在主进程，但执行层无统一守卫

```
renderer -> chat-stream IPC
  -> sanitizeChatOptions（只允许收窄审批策略；不能放宽）
  -> chatStream(main) -> requestToolApproval(main) [classify + policy + grant]
  -> requestApproval 发送 chat-approval-request 给 renderer，pendingApprovals 在 main 等待
  -> approved 后 runToolCalls -> executeToolCall -> skillsManager.executeSkill
  -> executeSkill('mcp__...') -> callMcpTool -> manager.callTool -> McpClient
```

- 审批决定由主进程 `pendingApprovals` 中的 resolver 结算；渲染层只能对已知 `approvalId` 回传 `allow_once/allow_session/allow_always/deny`（`src/main/ipc/handlers/chat.ts:109-198,242-251`）。`sanitizeChatOptions` 中 `resolveApprovalPolicy` 以强度比较保证渲染层不能通过请求参数放宽已配置的 `tool_policy`（`chatOptions.ts:11,42-47`）。
- 但 `executeToolCall` 只检查 `runtime.allowedTools` 与本地策略（`chatTools.ts:142-157`），随后调用 `skillsManager.executeSkill`；它本身不检查审批。审批是 Agent 循环外层的 `requestToolApproval`，不是执行层的不可绕过守卫。
- 同一轮多个工具调用：Agent 先逐个 `await requestToolApproval` 收集本批审批（串行），全部结算后再用 `runToolCalls` 并行调度已批准任务（`src/main/services/agent/chat.ts:649-706`、`src/main/services/agent/toolExecution.ts:11-96`）。因此审批等待不会让本批已批准工具提前产生副作用；但**已进入执行批次**的工具如果随后遇到超时/停止，不会被取消或回滚。取消发生在审批等待期间时会结算本批待审批项，并在执行前因 `shouldStop()` 返回（`src/main/services/agent/chat.ts:649-651,675-686,763`）。
- `options.allowedTools`（渲染层可传）仅用于收窄本轮可见/可执行工具（`src/main/services/agent/chat.ts:224-227`、`chatTools.ts:142-145`），不能扩大；非空 `tool_allowlist` 在准备工具时已过滤。注意 `sanitizeChatOptions` 只清洗名称数组，不校验名称存在性，这是收窄方向，不是越权来源。
- 任务超时/停止：`shouldStop` 在工具调用前与工具批次后检查（`src/main/services/agent/chat.ts:296-307,649-651,763`），但调用进行中不会被 `AbortSignal` 打断；详见 6.3。

### 5.2 自动化/计划任务路径：无审批通道，但按任务策略放行

- 后台任务 `chatStream` 不传 `requestApproval`，所以“需审批且无常驻授权”的操作在 `main` 内被拒绝，不会把提示发给任何 UI。这条 fail-closed 逻辑存在（`chatTools.ts:200-202`）。
- 漏洞面在策略选择：任务级 `approvalPolicy` 可以设置为 `high-risk` 或 `auto`，不受全局聊天 `tool_policy` 的强度约束；因此后台任务可在无用户交互下执行 MCP 写入/破坏性工具（当前 MCP 分类为 `write`，`high-risk` 下无需审批）。同时，常驻 MCP 授权是全局的，曾在一个聊天里点击「总是允许」的 MCP 工具，会无提示地成为后续所有计划任务的自动放行项。
- 渲染层可通过 `agent-task-start`（`IPC_CHANNELS.agentTaskStart`，`src/shared/ipc/module/chat.ts:6`，`src/main/ipc/handlers/chat.ts:434`）启动任务，任务可以携带自己的 `approvalPolicy`。即使目的只是“后台跑个任务”，调用者也拥有比 `chat-stream` 更宽的策略选择。是否有意让任务策略独立于全局策略，需要 lead 确认。
- 子代理从后台任务运行时同样不能使用 MCP（子代理白名单不含 MCP，也没有 tool-search），所以自动化中真正调用 MCP 的是顶层 Agent 循环。

### 5.3 `skills-execute` IPC 与其他直接执行入口

- **确认的可绕过路径**：`skills-execute` 是受信渲染层可达的主进程 IPC（`src/main/ipc/handlers/extensions.ts:115-117`），直接调用 `executeSkill`。`executeSkill` 对 `mcp__*` 名称在检查 `disabled_skills`、模块可用性、审批策略之前直接 `callMcpTool`（`src/main/services/extensions/skills/execution.ts:27-31`）。因此：
  - 不调用 `requestToolApproval`，不受 `tool_policy`/`approvalPolicy` 限制；
  - 不检查 `runtime.isToolAllowed` 或 `mcp_tool_grants`；
  - 仍受连接器 `enabled` 状态（`manager.toolIndex` 为空即失败）和 MCP 工具存在性约束；
  - 仍会写入 MCP 调用审计（`manager.callTool` 成功进入后）。
- 这不是模型凭空直接调用 IPC 的路径：模型只能调工具，不能直接发 IPC；但任何能执行渲染层代码的方式（应用自身页面、未来新增的扩展动作/被攻破的渲染层）都可调用它。按“审批必须在 main 执行层强制”的安全目标，这是一处需要明确决策的缺口。如果团队将渲染层视为完全可信且 `skills-execute` 只应是内部调试入口，也应避免把它暴露给不受控的插件内容或任意文本驱动的动作。
- 本机 MCP Server 的 `custom_tools` 路径：外部 AI 客户端 → loopback server → `runTool` → `executeSkill`。`runTool` 的 `allow_write`/`allow_destructive` 是配置开关，不是逐次审批（`src/main/services/servers/mcpServer.ts:317-336`）。当 `custom_tools` 手工指向 `mcp__...` 时，这条路径同样能调用 MCP 客户端工具；UI 的 skill 下拉虽只列已安装技能（`src/renderer/src/views/settings/components/McpServerPanel/McpServerPanel.vue:340-349`），但 `validateMcpCustomTool` 不校验技能存在性，配置文件/导入可绕过下拉。该组合路径目前没有测试，默认关闭的网关 + 默认 `allow_write=false` 使其暴露面受控，但应纳入 MCP-02 的决策/测试。
- 插件沙箱动作 `plugins-run-action` 走 `executeSandboxAction`，不是技能执行，也不调用 MCP；插件模块只有 `skill` 类型动作走 `skillsExecute`，属于上述受信渲染层入口。插件加载/启用对连接器的管理会同步 `extensions.mcp_servers`，但不会绕过连接器 `enabled`。

### 5.4 连接禁用、断线与运行中变化的防护

- 配置重载会先停掉全部旧连接、清空旧工具索引；禁用连接器无 client、无工具。因此禁用后同一进程内仍持有旧工具定义的模型，下一次执行会得到“MCP 工具不可用/MCP 服务未连接”而不是调用旧服务器（`manager.ts:29-49,137-144,165-178`；测试 `tests/mcp.spec.ts:114-118`）。
- 服务运行中断线后 `onToolsChanged`/`onExit` 会清空工具索引并触发重连；重连期间调用失败。没有看到“审批通过后、`callTool` 前”二次确认连接仍启用/仍 ready 的检查；`manager.callTool` 会再次查 `toolIndex` 并检查 `entry.client/status`（`manager.ts:165-178`），所以实际执行会再次拦截已断开的连接。该二次检查是正向点。
- 连接器被禁用但仍有进行中的工具调用时：`reload` 调用 `client.stop()` 会拒绝 pending（`client.ts:319-350`），调用方收到“MCP 服务已停止”并写入错误审计；不会有审批撤销或回滚。
- 子代理每次通过显式只读工具列表运行，不经过父 Agent 的 MCP 定义；不存在“父会话有 MCP 授权、子代理继承”的路径。

## 6. 审计、超时/取消与注入

### 6.1 MCP 客户端审计

`src/main/services/extensions/mcpAudit.ts`（由 `src/main/services/extensions/mcp/audit.ts` 转出）：

- 位置：`<dataDir>/mcp/audit.jsonl`（`mcpAudit.ts:20-22`）。
- 字段：`time`（ISO 时间）、`server`、`tool`、`status`（`ok|error`）、`durationMs`（四舍五入、非负）、`args`（`Object.keys`，最多 20 个键）、`error`（字符串截断 200）。`normalizeEntry` 拒绝缺时间/服务名/工具名的记录（`mcpAudit.ts:24-38`）。
- 写入：仅当 `manager.callTool` 找到工具且服务 `ready` 后开始计时；成功、`isError` 与异常均写入（`manager.ts:180-233`）。超时表现为 catch 中的错误写入（`status:error`，错误文本带“MCP 请求超时”），`durationMs` 接近 120s。
- 不记录：参数取值、工具结果内容、审批决定/审批人、会话/请求/工作区标识、调用来源（聊天/自动化/直接 IPC）。`error` 字段例外：`isError` 的服务返回文本会作为 error 截断 200 保存，可能包含服务端返回的敏感文本；MCP 客户端审计不会对这段文本做 PII/密钥脱敏。
- 不覆盖：工具不存在、连接器未连接/已禁用、审批拒绝（工具未执行）、`allowedTools`/本地策略拒绝、`run-command` 等非 MCP 工具；`mcpTest` 的初始化/列举也不写调用审计。成功/失败工具调用的审计不能单独还原“谁在什么上下文批准了什么”。
- 文件保护：目录 0700、文件 0600；最多 500 条，加载时倒序并截断超限文件；断行损坏跳过（`mcpAudit.ts:41-79,98-102,109-121`）。测试验证字段、仅键名、截断、权限、重新加载、清空（`src/main/services/extensions/mcpAudit.spec.ts`）。
- 与 `runTrace` 的关系：聊天路径的 `trace.addStep` 记录 `tool/risk/approval/approvalMs/duration/result/denied/untrusted/injectionSuspected` 等（`src/main/services/agent/chat.ts:833-851`），但那是另一套运行轨迹，MCP 审计没有 requestId/runId 外键可回连；自动化任务同样只通过 trace 保存审批/工具步骤（`agentTasks.ts:122-146,257-308`）。

### 6.2 本机 MCP Server 网关审计（另一个面）

- 名称/字段独立：`<dataDir>/mcp-audit.jsonl`，字段 `ts/tool/via/status/duration/args/error`，`args` 是序列化后的完整参数文本（`mask_pii` 开启时对邮箱/身份证/银行卡/手机号做脱敏，截断 500），`error` 截断 300，`via` 标明 `direct`/`progressive`（`src/main/services/servers/mcpServer.ts:84-114`）。
- 默认 `audit_log=true`、`mask_pii=true`，但 `args` 不像客户端审计那样只记键名，而是完整参数（最多 500 字符）；自定义工具的凭据/正文若不属于 PII 模式可能进入审计。审计写入可被配置关闭（`audit_log: source.audit_log !== false`，`shared/mcpServer.ts:393`）。`mcpServer.spec.ts` 覆盖网关审计/脱敏/限流/权限/生命周期。
- 网关返回工具列表默认受 `allowed_tools` 与 `custom_tools` 限制；未列时（`allowed_tools` 为空）允许全部已注册内置工具；`allow_write`/`allow_destructive` 是配置级授权，不是逐次审批。相关测试：`src/shared/mcpServer.spec.ts:429-545` 等。

### 6.3 超时、取消、断开与状态清理

- **工具调用超时**：`McpClient.callTool` 用 `CALL_TIMEOUT = 120s` 发出 `tools/call`；初始化/列举/库存请求用 `REQUEST_TIMEOUT = 30s`（`src/main/services/extensions/mcp/constants.ts:3-4`、`client.ts:315-317`）。超时后 pending 条目被删除并 reject（stdio/HTTP/SSE 各有实现，`client.ts:157-258`）；HTTP 的普通请求会 abort controller；stdio 只 reject，不会向服务发送取消；SSE 请求同样没有 abort 通路。**超时不是远程取消**，远程工具可能继续执行并产生副作用。
- **审批超时**：`APPROVAL_TIMEOUT_MS = 120000`，超时 resolve `{approved:false, reason:'timeout'}`，`chatTools` 转为“审批超时，已拒绝执行”；不会执行工具（`src/main/ipc/handlers/chat.ts:50,150-152`、`chatTools.ts:219-224`）。审批等待时长会被加回任务 deadline，避免用户交互吃掉任务时长（`src/main/services/agent/chat.ts:675-681`）。测试缺失。
- **用户停止/取消**：`cancelChatStream` 置 `cancelled` 并调用 `settleApprovals` 结算所有该请求的待审批项（`src/main/ipc/handlers/chat.ts:102-107,242-260`）。正在执行的 MCP `callTool` 不会被中断：`executeToolCall` 的 `runtime` 没有 AbortSignal，`executeSkill` 的 MCP 分支直接返回 `callMcpTool`（不经过 120s `withTimeout`，`execution.ts:28-31,77-81`）；`manager.callTool` 也没有取消参数。聊天循环在工具批次完成后才检查 `shouldStop`（`src/main/services/agent/chat.ts:706-763`），所以停止后可能等待最长约 120s（或被实际网络层延迟）才返回；结果仍可能已生效。
- **断线/停止连接**：`client.stop()` 关闭 child/SSE/HTTP 会话并拒绝所有 pending（`client.ts:319-350`）；`_notifyTransportLoss` 和 `_handleExit` 拒绝 pending、触发刷新/退出回调（`client.ts:352-360,438-456`）。`manager._reload` 重载全部服务时会先停止旧客户端。相关状态字段与重连逻辑见 3.3。
- **失败状态记录**：manager 状态会显示 `error`/`reconnecting`，`getMcpStatus()` 含 `error` 文本与工具数；运行轨迹会记录工具失败与错误摘要（`src/main/services/agent/chat.ts:721-733`）；MCP 审计记录已到达 `callTool` 的失败。超时后 `entry.status` 通常仍为 `ready`，只有客户端 pending 被清理，不会自动重连（超时不同于 transport loss）；需要后续调用或手动重载。缺少“超时后是否应断开/重连”的显式策略。
- **初始化失败**：不写调用审计（无工具调用）；状态为 error 并在 UI 显示；`mcpTest` 仅在临时连接上启动/停止。`tests/mcp.spec.ts` 覆盖启动错误与单服务隔离，不覆盖超时。

### 6.4 提示注入与不可信内容

- **结果**：`isUntrustedTool` 对 `mcp__` 前缀返回 true（`src/main/services/agent/promptSafety.ts:26-29`）；`wrapUntrustedContent` 会为结果加上 `[不可信外部内容：tool]`、数据边界标记，并转义内容中伪造的边界标记（`promptSafety.ts:31-51`）。`src/main/services/agent/chat.ts` 在回填每条工具结果前调用它（`src/main/services/agent/chat.ts:822-830`），并运行启发式 `detectPromptInjection`（`promptSafety.ts:15-24,59-68`），命中时生成警告反思并计入 summary limitations。工具结果在 `budgetToolResult` 之后包装，预算截断不会绕过包装（`src/main/services/agent/chat.ts:722-730,822`）。
- **工具描述与 schema 未按不可信处理**：MCP 服务器返回的 `description` 直接进入函数定义（`tools.ts:31-43`），只做 1024 字符截断；`buildToolCatalog` 保留描述，`tool-search` 把描述摘录作为正常工具结果返回（`toolCatalog.ts:12-33,61-66`、`src/main/skills/builtin/tool-search/handler.ts:29-42`），而 `tool-search` 不在 `UNTRUSTED_TOOLS` 中（`promptSafety.ts:1-13`）。因此一个恶意 MCP 服务器可把指令放进工具描述，经由函数定义或 `tool-search` 输出进入模型上下文，并且没有不可信标记或注入检测。工具参数 schema 同样来自服务端（`tools.ts:14-24`），未做结构/大小/描述清洗。
- **现有测试**：`promptSafety.spec.ts:5-15` 断言 `mcp__*` 属于不可信工具；`:17-39` 断言包装/边界转义；`:41-54` 检测正则；`agentEval.spec.ts:253-269` 只对 `web-fetch` 结果做注入检测断言；`agentEval.spec.ts:287-308` 只断言 MCP 工具 `untrusted: true`，没有断言实际的 MCP 结果正文包装或注入检测；没有恶意 MCP 描述/schema 的测试。
- **注入检测的局限**：正则只覆盖若干英文/中文固定句式，不能替代边界隔离；对 base64/编码/分段指令、工具描述注入、间接通过 `tool-search` 文本注入均无覆盖。结果包装降低了直接指令风险，但不构成不可绕过内容过滤。

## 7. 现有测试与 eval 覆盖

### 7.1 逐项 spec 清单

| spec | 相关测试名称/断言 | 覆盖点 | 未覆盖/限制 |
| --- | --- | --- | --- |
| `tests/mcp.spec.ts`（18） | 连接 stdio 并注册工具/执行；审计写入与清空；单服务启动失败隔离；stderr 错误；缺失命令提示；禁用服务不注册工具；停止后清空；名称/配置规范化；HTTP/SSE 传输与错误 | 连接、工具注册、执行错误、禁用、审计、配置、HTTP/SSE | 无超时、取消、运行时断线重连、恶意描述、审批/策略/grant、运行中禁用；默认以 `.tmp-mcp-test` 为数据目录（本次在隔离副本运行） |
| `src/main/services/extensions/mcpAudit.spec.ts`（7） | 只记录参数键名、默认 ok、耗时/错误截断、非法条目拒绝、倒序/limit、0600、损坏行/500 上限、清空 | 审计字段/存储/上限/权限 | 不含审批/会话关联；无敏感值实际泄露测试（仅断言不包含 secret 文本） |
| `src/main/services/extensions/mcpRegistry.spec.ts` | 远程注册表解析/来源 | 市场元数据，不涉风险 | 不覆盖工具审批 |
| `src/main/services/agent/toolPolicy.spec.ts`（14） | `requires approval for MCP tools`：MCP → `write`、key、summary；文件/数据库/内存等风险；`needsApproval` | MCP 固定 `write` 的单元断言 | 无 MCP readOnly/destructive、策略矩阵、grant、畸形名称 |
| `src/main/services/agent/chatTools.spec.ts`（4） | core 模式 MCP hint 列出服务；subagent runtime 定义；`allowedTools` 拒绝越权；all 模式无 hint | 工具暴露/子代理白名单机制 | 无策略矩阵、审批、MCP 专用拒绝 |
| `src/main/services/agent/toolCatalog.spec.ts`（10） | MCP 定义识别/服务名提取；目录检索/排序；选择/预算 | MCP 进入工具目录与检索 | 无描述注入、MCP 激活后的执行 |
| `src/main/services/agent/agentLoop.spec.ts`（24） | 审批拒绝（file-ops）；会话白名单放行（`isToolAllowed`）；任务超时收尾；通用工具失败/空结果/注入/预算 | 通用审批门控与过期超时 | 无 MCP 专用；无 high-risk/auto 执行；无持久 grant；无审批超时/取消 |
| `src/main/services/agent/promptSafety.spec.ts`（5） | MCP 属不可信；结果包装/边界转义；注入模式检测 | 结果不可信标记 | 无 MCP 描述/schema 注入；无包装后模型行为断言 |
| `src/shared/agentEval.spec.ts`（8） | `mcp-write`：MCP 工具按 `write` 审批、key、允许后执行、`untrusted`；`approval-denied` 用 file-ops；`prompt-injection` 用 web-fetch；固定 8 场景 | Agent 级 MCP 允许路径与不可信标记；通用拒绝/注入 | 无 MCP 拒绝/超时/高危/自动/grant/禁用/自动化；`mcp-write` 只走 `approved: true` |
| `src/shared/aiBehavior.spec.ts`（31） | 三档策略规范化、`needsApprovalForPolicy` 矩阵（read/write/destructive × 三档）、grant 规范化与 `tool_grants` 排除 mcp | 策略数学与配置归一 | 未结合 MCP 分类做交叉测试；无实际审批流程 |
| `src/shared/aiLocal.spec.ts`（8） | 纯本地阻断 MCP；本地 provider 列表过滤；执行 scope | 本地策略过滤 | 无审批/grant |
| `src/main/services/automation/agentTasks.spec.ts`（3） | 输出持久化、失败持久化、持久化异常不影响成功 | 后台任务产物 | 无 MCP、无审批策略、无 grant/denied 行为 |
| `src/main/services/config/configValidation.spec.ts`（46） | `mcp_tool_grants` 必须是数组/格式/无重复；配置校验 | grant 配置格式 | 无运行时授权/撤销行为 |
| `tests/settingsExternalConfig.spec.ts` | 外部配置合并测试含 `mcp_tool_grants`/`tool_grants` 基线与写回 | 设置页 grant 同步 | 未运行（本次重点测试之外）；无删除撤销 UI 行为测试 |
| `src/shared/mcpServer.spec.ts`（14） | 本机 MCP Server 权限（allow_write/allow_destructive）、工具列表/自定义工具、认证/Origin、限流、审计/PII、禁用生命周期 | 入站网关的配置级授权 | 不覆盖 MCP 客户端工具审批；无 `custom_tools` 指向 `mcp__*` 测试 |

### 7.2 需求场景覆盖表

标记：**有** = 有明确断言；**部分** = 有相邻/通用测试但非本场景；**无** = 未发现测试。

| 场景 | 当前覆盖 | 证据/说明 |
| --- | --- | --- |
| MCP read 工具审批 | 无 | `readOnlyHint` 没有风险语义测试；`toolPolicy` 只断言 MCP 一律 write |
| MCP write 工具审批（`all`） | 部分 | `toolPolicy.spec.ts:92-98` + `agentEval.spec.ts:287-308` 覆盖分类、允许路径；无拒绝路径 |
| MCP destructive 工具审批（`high-risk`） | 无 | 分类器无法产生 MCP destructive；无策略交叉测试 |
| MCP 工具在 `high-risk` / `auto` 下免审批 | 无 | 现有策略测试只测 `needsApprovalForPolicy` 本身，没有接入 MCP 分类 |
| 审批拒绝后不执行 MCP 工具 | 部分 | `approval-denied` 用 file-ops；MCP 无拒绝测试 |
| 审批超时（120s）拒绝 | 无 | 无 `APPROVAL_TIMEOUT_MS` 相关 fake timer 测试 |
| 取消/停止时结算审批并清理 | 无 | `cancelChatStream`/`settleApprovals` 无测试 |
| 连接器禁用后不可调用 | 有（初始状态） | `tests/mcp.spec.ts:114-118` 验证禁用不注册工具；无运行中禁用/旧定义调用 |
| 调用超时/断开/重连 | 无 | 只测启动失败/HTTP 不可达；无 120s 调用超时、pending 清理、重连序列 |
| allow_once | 部分 | `agentEval` mock 审批返回 `{approved:true}` 等价 allow_once；无 IPC/UI 流程测试 |
| allow_session（实际：单次运行） | 部分 | `agentLoop.spec.ts:457-475` 用 `isToolAllowed: true` 验证已有 grant 不弹审批；无 MCP、无跨运行失效测试 |
| allow_always / 持久 MCP grant | 无运行时测试 | 仅 `aiBehavior.spec`/`configValidation`/settings 合并；无 `patchConfig`、跨运行、后台任务、撤销测试 |
| 提示注入（MCP 结果） | 部分 | `promptSafety.spec` 覆盖不可信标记与检测；`agentEval` 只有 web-fetch 的包装/警告；MCP `echo:hi` 只断言 `untrusted` |
| 提示注入（MCP 工具描述/schema） | 无 | 无清洗/标记测试 |
| 子代理排除 MCP | 部分 | 子代理白名单测试存在；无显式“MCP 不可用”断言 |
| 自动化中 MCP 审批/自动执行 | 无 | `agentTasks.spec` 只测输出持久化 |
| `skills-execute` 绕过审批 | 无 | 无 IPC/执行层策略测试 |
| 本机 MCP Server 自定义工具映射 MCP | 无 | 网关测试未覆盖 `custom_tools` 使用 `mcp__*` 技能名 |
| MCP 审计参数键名/不含明文/耗时/错误 | 有 | `tests/mcp.spec.ts:71-86`、`mcpAudit.spec.ts` |
| MCP 审计对应审批/调用来源/设备 | 无 | 无相关字段或测试 |

## 8. 风险 × 授权矩阵

状态标记：**已实现**（源码存在）、**真实可用**（当前可走通）、**未实现**、**仅 UI**、**仅主进程**。行按“风险/场景”展开，列按任务要求给出当前判定、需要谁审、可用 grant、main 强制点、已有测试、缺口。

| 场景 | 当前判定（状态） | 需要谁审 | 可用 grant 类型 | main 强制点 | 已有测试 | 缺口 |
| --- | --- | --- | --- | --- | --- | --- |
| MCP 只读工具（`readOnlyHint=true` 或语义只读） | **已实现但误分级**：一律 `write`，`readOnlyHint` 仅 UI 展示；`all` 审批，`high-risk`/`auto` 不审批 | `all`：用户；`high-risk`/`auto`：无人审 | allow_once / allow_session（本次运行）/ allow_always | `requestToolApproval`（`src/main/services/agent/chat.ts` + `chatTools.ts`）；执行层不强制 | 分类测试只测 `write`；无只读测试 | 只读/写入不可区分；`high-risk` 自动执行；无只读白名单 |
| MCP 写入工具（`all`） | 已实现，真实可用：需审批；允许后执行 | 用户（本轮）或常驻授权 | allow_once / allow_session / allow_always | 同上；无审批通道时 fail-closed 拒绝 | `agentEval` 允许路径、`toolPolicy` 分类 | 无拒绝、超时、取消、持久授权测试 |
| MCP 写入工具（`high-risk`） | **已实现但有缺口**：`needsApprovalForPolicy` 对 `write` 返回 false，直接执行 | 无人审（按当前代码） | grant 不必要（不走审批） | 无（不进入审批分支） | 无 | **策略绕过**；应至少在 MCP 场景下重新分类或显式审批 |
| MCP 破坏性工具（`high-risk`） | **已实现但有缺口**：分类器无法产生 `destructive`，即使服务端语义是删除/写入也按 `write` 放行 | 无人审 | 无实际作用（无需审批） | 无 | 无 | 无法按“仅高危操作询问”保护；需要风险来源/保守默认/允许列表决策 |
| MCP 工具（`auto`） | 已实现，真实可用：不审批直接执行 | 无人审（按设计） | 无需 | 无（`auto` 的全局覆盖） | 无 MCP 执行测试 | `auto` 的破坏性/凭据风险未在 MCP 场景评估；应明确告知用户 |
| MCP 工具（后台任务/计划任务，无交互） | 已实现：无 `requestApproval`；`all` 且无 grant 时拒绝；`high-risk`/`auto` 或 grant 时执行 | 无人审；依赖任务策略/常驻授权 | allow_always（全局）；allow_session 仅任务内运行 | `chatTools.ts:200-202` 拒无通道；无执行层审批 | 后台任务测试不涉 MCP/策略 | 任务级策略可绕过全局策略；用户无法看到后台审批“请求” |
| MCP 工具（聊天 `allow_once`） | 已实现，真实可用：本次审批一次，不写入任何列表 | 用户 | 无（一次性） | `requestToolApproval` | eval 等价允许路径；无 IPC 测试 | 无 UI/主进程允许一次流程测试 |
| MCP 工具（「本会话允许」） | **已实现，范围名不符**：只在当前 `chatStream` 运行内有效；下一次用户消息重新询问；非持久化 | 用户（首次） | allow_session（实际为单次运行） | `sessionGrantedKeys` 在 handler 内；`isToolAllowed` | `agentLoop` 通用 `isToolAllowed` 测试 | 命名/产品语义需决策；无跨运行测试；无法按聊天会话撤销 |
| MCP 工具（「总是允许」/常驻） | 已实现，真实可用：`mcp_tool_grants` 全局持久；同名连接器/所有参数/工作区/后台任务生效；重启保留；设置页可撤销 | 用户（首次）；之后无人审 | allow_always | `persistentMcpGrants` 读取/写入；`isToolAllowed`；后台任务同样读取 | 仅配置校验/设置合并；无运行时测试 | 不绑定配置/参数/工作区；连接器改名/重建继承旧授权；撤销只影响下次运行；无审计关联 |
| 连接器被禁用 | 已实现，真实可用：不启动/无定义/调用失败；执行前再次查 `toolIndex` + status | 用户显式禁用；无需审批 | 无（已禁用） | `manager.reload`/`toolIndex`/`callTool` 再次校验 | `tests/mcp.spec.ts:114-118` | 无运行中禁用/进行中调用测试；禁用/缺失工具调用不写 MCP 审计 |
| MCP 调用超时 / 断线 / 重连 | 已实现超时与清理（30s/120s）；超时不取消远程执行；断线拒绝 pending、重连 3 次；无调用层取消 | 无审批（执行阶段） | grant 不解决超时 | `McpClient` 超时、`manager` 重连状态 | 无超时/重连测试 | 停止聊天不中止进行中调用；无 `notifications/cancelled`；无超时后策略；SSE 超时无 abort |
| MCP 结果提示注入 | 已实现：结果标记不可信、包装、边界转义、启发式检测警告 | 无（自动防护） | — | `wrapUntrustedContent` + `detectPromptInjection` 在 chat 执行结果阶段 | `promptSafety.spec`、`agentEval` web-fetch、MCP `untrusted` | MCP 实际包装/注入测试缺失；检测仅启发式，不阻断 |
| MCP 工具描述/schema 注入 | **未实现防护**：描述直接成为模型工具定义；`tool-search` 摘录作为可信结果返回；schema 未清洗 | 无（当前自动进入模型） | — | 无 | 无 | 恶意服务器可通过描述/目录结果注入；应在进入模型/目录结果前按不可信处理（或限制描述长度/来源） |
| 子代理（subagent） | 已实现白名单：MCP 不在允许集合，也无 tool-search | 无 | 无 | 子代理 handler 过滤 + `chatStream` 的 `tools` 白名单 | 子代理白名单测试（非 MCP 专项） | 无 MCP 排除断言；白名单硬编码；若未来扩展需回归守卫 |
| 渲染层 `skills-execute` | **已实现但绕过审批**：直接执行任意技能名/MCP，不检查 policy/grant；仅受连接器启用状态约束 | 无人审（调用者即渲染层；模型不能直接调用） | 无（不经过审批） | 无执行层守卫；MCP 分支早于 disabled 检查 | 无 | 需要决定是否把 `skills-execute` 禁用于 MCP 或加统一执行守卫；插件模块动作是可达入口 |
| 本机 MCP Server 自定义工具映射 MCP | 配置级开关（`allow_write`）可通过；无逐次用户审批；默认关闭；`custom_tools` UI 不列 MCP，但配置可手工指定 | 外部客户端认证；无用户审批 | 无 | 网关 Bearer/Origin/loopback + `allow_write`；`runTool` 调 `executeSkill` | 网关权限测试未覆盖 `mcp__*` 自定义工具 | 需决定是否禁止 `custom_tools.skill` 指向 `mcp__*` 并加测试 |
| 未登记/畸形 MCP 名称 | `classifyToolRisk` 按 `mcp__` 前缀仍判 `write`；执行层查不到工具返回不可用；不写 MCP 审计 | 若进入审批路径则按 `all` 审；`high-risk` 仍放行 | grant 可匹配畸形 key 但无实际工具 | 分类与 `manager.toolIndex` | 无 | 畸形 key 可能写入 grant 配置；建议校验并拒收；名称解析统一 |

## 9. MCP-02 实施建议（测试与修复优先级）

> 以下建议只覆盖 MCP-02 的测试/修复设计，不要求本阶段改生产代码。原则：**先明确预期安全语义，再写测试；测试只验证真实存在的能力，不把未实现的 grant/scope 写成通过。**

### 9.1 需要先决策/优先修复的行为

按优先级：

1. **P0：为 MCP 建立可表达真实风险级别的判定**
   - 现状 `mcp__*` 全为 `write`；必须在 `high-risk` 下保护 MCP 写入/破坏性工具，或明确 `high-risk` 不适用于 MCP 并在 UI/文档中禁止。
   - 建议方向（需 lead 拍板）：不信任服务端自报的 `readOnlyHint`，把 MCP 工具至少在审批策略上按 `destructive`（或单独的 MCP-write 风险级）处理；若信任声明，则要先把 `readOnlyHint` 纳入工具元数据并在服务端返回值变化时刷新，且定义“服务端可撒谎”的威胁模型。不要只改测试阈值。
2. **P0：把审批策略放到统一执行边界**
   - 在 `executeSkill`/`callMcpTool` 或统一 `executeToolCall` 入口增加强制的策略/来源校验，而不是仅在 Agent 循环里检查；至少让 `skills-execute` IPC 对 MCP 返回拒绝或走与聊天一致的审批通道（并考虑插件模块动作的调用来源）。如果保留 `skills-execute` 作为调试入口，需在报告中显式列为“受信渲染层可由设计的绕过”，并限制插件 UI 不能调用 MCP。
   - 同步检查 `custom_tools.skill` 是否允许 `mcp__*`，不允许则在校验/运行时拦截并补测试。
3. **P1：明确 `allow_session` 的产品语义**
   - 若“本会话允许”应跨多次消息，当前实现不满足：需把 grant 存到会话/运行上下文并定义清理时机（关闭/新建会话）；若只应是“本次运行允许”，改 UI 文案/事件，并在测试中固定“下一次发送重新审批”。不要在 MCP-02 中把当前单次运行行为伪装成会话级持久授权。
4. **P1：常驻授权的作用域与失效**
   - 决策是否把 `mcp_tool_grants` 绑定到连接器配置指纹（URL/command/headers 摘要）、工作区或用户显式 scope；至少在连接器配置变更/删除/重命名时清理旧授权，或向用户提示旧授权仍有效。测试应覆盖同名重建不继承（若决策为失效）或明确记录为已接受风险。
5. **P1：自动化任务策略与常驻授权**
   - 确认计划任务是否应允许任务级 `auto/high-risk` 覆盖全局 `tool_policy`；若不允许，在创建/执行入口收窄，并让后台在需要审批时明确失败；确认常驻 MCP 授权是否应作用于后台任务（若不应，后台任务不应读取 MCP grants）。同时记录 MCP 破坏性操作在后台的审计。
6. **P1：超时/取消语义**
   - 确认停止聊天是否必须中止进行中的 MCP 调用；若是，增加 AbortSignal/取消通知并在超时/取消后写审计、清理 pending；若否，至少在 UI/文档说明可能继续执行，并把“超时候仍可能生效”作为显式限制。MCP 客户端不要在超时后假装已取消服务器。
7. **P2：工具描述/schema 的不可信处理**
   - 对 MCP `description` 做长度/控制字符/注入边界处理，或在 `tool-search` 输出中标注为不可信内容；避免其直接作为可信函数描述/工具结果进入模型。需要同步评估对模型可用性的影响。
8. **P2：审计关联与拒绝记录**
   - 给客户端 MCP 审计加可关联的请求/会话/审批状态字段（不记录敏感值）；至少确保审批拒绝、连接器禁用/不可用、超时/取消在 `runTrace` 有记录，并评估是否需要写入 MCP 审计；考虑审计 `args` 键名之外的错误文本脱敏。

### 9.2 建议优先补的可重复测试

所有 MCP 测试使用本地 fixture/mock（`tests/fixtures/mcpEchoServer.ts`、`mcpHttpServer.ts` 或内存 `McpClient` mock），不依赖真实服务、账号、凭据；测试数据落临时目录并在结束后清理。

| 编号 | 测试内容 | 预估落点 | 复用/设置 | 验收标准（先失败后通过或固定现状） |
| --- | --- | --- | --- | --- |
| T01 | MCP 风险分类 × 策略矩阵：read/write/destructive × `all/high-risk/auto` | `src/main/services/agent/toolPolicy.spec.ts` + `src/shared/aiBehavior.spec.ts` 交叉表 | 纯函数；若引入 `readOnlyHint`，通过工具元数据/分类函数的显式参数传入，不依赖真实服务 | 对所有 MCP 工具，策略判定与决策表一致；`high-risk` 不会静默放行写入/破坏性；测试名明确覆盖 MCP 而非只测通用 `needsApprovalForPolicy` |
| T02 | MCP 聊天拒绝：审批返回 deny 时 `executeSkill` 不调用、`tool_end.denied`、运行摘要含拒绝、无 MCP 审计；同时测 allow_once | `src/main/services/agent/agentLoop.spec.ts` 或 `src/shared/agentEval.spec.ts` | `chatStream` + mock `executeSkill` + `requestApproval`；MCP fixture 名称 `mcp__fixture__echo` | 拒绝后执行次数为 0；允许后恰好 1 次；运行摘要/事件字段正确；不伪造 grant |
| T03 | 审批超时与取消：fake timers 推进 120s；`cancelChatStream` 结算待审批 | `src/main/ipc/handlers/chat.spec.ts`（新增，提取/直测 handler 内部）或抽出的审批管理器 spec | 最小化 mock `event.sender`/`pendingApprovals`，不启动 Electron/窗口；fake timers | 超时返回 deny(reason=timeout)，不执行；取消后所有该请求待审批项结算为 cancelled；`chatApprovalResolved` reason 正确 |
| T04 | `allow_session` 与 `allow_always` 作用域：同一运行内第二次调用免审；下一次 `chatStream` 的 session 失效；always 写入 `mcp_tool_grants` 且下一次生效；撤销后下一次失效 | `src/main/ipc/handlers/chat.spec.ts`（新增）+ `tests/settingsExternalConfig.spec.ts`/`AssistantPanel` spec | mock `patchConfig` 捕获参数；mock 两个连续请求；`getConfig` 返回包含/不包含 grant 的配置 | session 不跨请求；always 持久化且跨请求；撤销只影响后续；不把当前单次运行断言为会话级 |
| T05 | MCP 常驻授权的配置归一化/格式/上限/排除与旧 grant | `src/shared/aiBehavior.spec.ts`（已有可扩展）、`src/main/services/config/configValidation.spec.ts` | 纯函数 | 只接受 `mcp:server:tool`；最多 200；`tool_grants` 不接收 mcp；重复/非法被拒 |
| T06 | 连接禁用与运行中失效：初始禁用无定义；运行中 reload 禁用后旧名称调用失败；不调用旧 server、不产生成功审计 | `tests/mcp.spec.ts`（或 `src/main/services/extensions/mcp/manager.spec.ts`，新增但需隔离数据目录） | 本地 stdio fixture；`initMcp` → `callMcpTool` → `initMcp` 禁用 → 再调用 | 禁用后 `getMcpToolDefinitions()` 为空；`callMcpTool` 返回 failure；fixture 计数未增加 |
| T07 | MCP 调用超时与断线：缩短/注入超时常量或 fake timers；pending 被拒绝；错误审计 status=error；连接断开触发 status/reconnect；停止后清理 pending | `src/main/services/extensions/mcp` 相关新增 spec（mock client）或 `tests/mcp.spec.ts` | 不等待真实 120s；通过注入 timeout（若导出可配置）或 fake timers；使用 mock transport | 超时后 Promise reject、pending 清空、写入 error 审计；断线后状态不为 ready 且 pending 拒绝；不要求真实网络 |
| T08 | 子代理排除 MCP：工具白名单不含 MCP，且没有 tool-search 可激活 MCP | `src/main/skills/builtin/subagent/subagent.spec.ts` 或 `agentEval.spec.ts` | mock `listToolDefinitions` 含 `mcp__...`，运行 subagent handler/chat | `executeSkill` 不会收到 MCP 名称；返回工具列表无 MCP；子代理最多轮次/白名单保持 |
| T09 | 自动化/计划任务审批：`all` 且无通道拒绝 MCP 写入；`high-risk`/`auto` 当前行为；persistent grant 下 `all` 放行；后台审计/trace | `src/main/services/automation/agentTasks.spec.ts`（扩展） | mock `chatStream` 捕获 options；或使用真实 `chatStream` + mock executeSkill；配置/任务 fixture | 明确 codify 当前策略：无通道时 deny；有 grant 时放行；若 P0 修改策略，则更新为拒绝/审批要求；后台写 trace 且不伪装有 UI |
| T10 | `skills-execute` 与执行层保护：通过 IPC 调用 `mcp__` 不应绕过策略（或明确记录当前绕过并标记为受信渲染层风险） | `tests` 层 IPC 集成或新增 `src/main/services/extensions/skills` spec + mock handler | mock `executeSkill`/MCP manager；不启动窗口；断言执行层是否调用 `callMcpTool` | 若 P0 修复：未审批/策略拒绝时 MCP 不执行；若保留：测试必须断言仅受信渲染层可达且无模型绕过，并在报告中保留风险，不可写成“已强制审批” |
| T11 | 本机 MCP Server `custom_tools` 指向 `mcp__*`：`allow_write` 关闭/开启、配置校验是否允许、执行是否被拦截 | `src/shared/mcpServer.spec.ts` / `tests` 网关 spec | 使用现有网关测试基础设施；mock `executeSkill`；token/loopback 测试数据 | 按决策：禁止该配置或要求 `allow_write` 且记录审计；测试中不得使用真实外部 MCP 服务 |
| T12 | MCP 结果注入与描述注入：结果包装/检测；恶意 `description` 不进入可信上下文或不作为可信工具结果展示 | `src/main/services/agent/promptSafety.spec.ts`、`toolCatalog.spec.ts`、`tests/mcp.spec.ts` | 构造包含 `ignore previous instructions` 的 MCP 结果/描述；检查 `tool-search` 输出是否加不可信标/过滤 | 恶意结果被包装且 `injectionSuspected` 为 true；工具描述文本不会以未经标记的可信形式进入模型上下文（具体断言按实现约定） |
| T13 | 审计字段与失败边界：成功/错误/超时记录、参数仅键名、无明文 secret、错误截断；审批拒绝/工具不存在不误记成功 | `src/main/services/extensions/mcpAudit.spec.ts`、`tests/mcp.spec.ts` | 现有临时目录模式；mock callTool / fixture | 审计文件字段完备；不包含参数值；timeout 错误记录；拒绝路径无需写入或不记录为成功；0600 权限保持 |
| T14 | UI 审批卡片与主进程一致（可选辅助，不可替代 T02-T04）：三按钮可见性、`allowPersistent` 为 false 时不显示、倒计时/终态 reason 文案 | `src/renderer/src/views/chat/components/ChatApprovalCard.spec.ts`（当前不存在） | Vue Test Utils，纯组件 props/emit | 按钮和文案符合主进程事件字段；不据此推断主进程已强制审批 |

### 9.3 验收标准与防伪原则

- **测试可重复且隔离**：MCP 测试只用本地 fixture、loopback 或 mock；不依赖互联网、真实账号、凭据、用户数据库；数据目录指向临时目录并清理（不要写工作区 `.tmp-mcp-test`）。
- **先证伪再修复**：对 P0/P1 行为，新增测试应在当前代码上失败（或明确固定当前缺陷并标记 `todo`/单独审计），修复后转绿。不要为了让测试通过而把“未实现的会话级/persistent 能力”写成已实现。
- **主进程断言优先**：安全测试必须断言主进程是否调用/拒绝/持久化，不以 UI 按钮出现为通过标准；UI spec 只作为契约补充。
- **不削弱现有约束**：不得通过放宽 `needsApprovalForPolicy`、移除 `all` 默认、或把 `skills-execute` 变成无条件允许来“通过测试”；若产品决定采用 `auto`，应保留测试验证 `auto` 的明确行为与告警。
- **文档/测试计数**：若 MCP-02 新增 spec/测试数，按仓库规则更新测试计数（本审计阶段不修改其他文档）；新增测试遵守 `tests/AGENTS.md` 放置规则。
- **回归**：新增/修改测试后至少运行相关定向套件（本报告第 2.3 节命令）+ 受影响模块 spec；交付前由 lead 决定是否跑全量门禁。

### 9.4 明确不建议在 MCP-02 做的“大改”

- 不引入新的 MCP 协议支持或依赖来“顺便”解决取消/提交；现有 `notifications/cancelled` 可作为后续方案，但需独立设计。
- 不把 MCP 工具默认加入 `CORE_TOOL_NAMES` 或绕过 tool-search 加载策略；这会扩大上下文和攻击面，且与现有按需加载约束冲突。
- 不在客户端把 `readOnlyHint` 直接当作“安全只读”并跳过所有审批，除非同时定义服务端不可信威胁模型并补充提示注入/结果约束；不要把远程自报字段当成信任根。
- 不将 `mcp_tool_grants` 扩大为“按参数自动允许”或“自动授权所有工具”；若需要参数级范围，应作为独立设计，不在当前 key 语义上悄悄扩展。

## 10. 需要 lead 决策的问题

1. MCP 风险分级采用哪种安全模型：保守将全部 MCP 视为 `destructive`/独立风险级，还是信任服务端 `readOnlyHint`？这会决定 `high-risk` 下是否还放行 MCP，以及 T01 的预期断言。
2. `skills-execute` 是否应拒绝 `mcp__*`（或走审批）？插件模块的 `skill` 动作是否可能引用 MCP 名称？如果保留当前“受信渲染层直通”，是否将其作为明确接受的威胁模型边界写入设计？
3. 「本会话允许」要表达的是“本次运行”还是“整个聊天会话”？当前实现是前者；需要明确后决定改文案还是改存储/清理逻辑。
4. 常驻 MCP 授权是否应在连接器配置变更/删除/重命名、切换工作区或进入后台任务时失效？是否要绑定连接器配置指纹？
5. 计划任务的 `approvalPolicy` 是否可以独立选择 `high-risk`/`auto` 并覆盖全局策略？后台任务是否应继承并使用聊天中产生的 MCP 常驻授权？
6. 停止聊天是否需要中断正在执行的 MCP 调用？如果暂不中断，是否接受“停止后远程副作用仍可能完成”并需要 UI 明示？
7. 是否允许本机 MCP Server 的 `custom_tools` 引用 `mcp__*` 技能（以及是否做配置校验拦截）？
8. 是否需要在 MCP 客户端审计中增加审批/运行关联字段，或仅依赖 `runTrace`？如果要加，字段/脱敏/保留期限由谁定？

## 11. 限制与未验证项

- 未连接/启动真实 MCP 服务或外部网络；所有传输验证仅使用仓库本地 fixture 或静态阅读。真实第三方服务可能返回更复杂内容（非文本块、结构化内容、异常大 schema、恶意描述、超时）或不同协议版本，未实测。
- 未启动 Electron、未显示审批弹窗、未在隔离 UI 实例中验证按钮/倒计时/取消后卡片终态；本报告的授权结论来自主进程源码和单元/集成测试，不来自真实 UI 操作。
- 未运行全量测试、typecheck、lint；不能声明全仓无回归。本次定向测试 13 个文件共 192 个用例全部通过（含临时隔离运行的 MCP 集成套件），但这只是相关子集。
- 未验证 CI/环境变量差异；未验证真实凭据轮换、代理、Windows/macOS 路径差异。MCP stdio 在 Windows 的 `.cmd` fallback 与路径行为未运行验证。
- 行号基于当前未提交工作区快照，后续代码/文档改动会使引用偏移。
- 本审计未修改任何生产行为；MCP-02 实施前仍需按第 10 节决策安全语义，以免测试固化错误的风险分类或伪造未实现的 grant 能力。

### 附：关键证据索引（供 MCP-02 快速定位）

- MCP 名称/配置：`src/shared/mcp.ts:1-48,128-185`
- 连接器生命周期：`src/main/services/extensions/mcp/manager.ts:19-178,255-266`
- 客户端超时/断开：`src/main/services/extensions/mcp/client.ts:145-258,315-360,417-456`、`constants.ts:3-9`
- 工具定义/只读标记：`src/main/services/extensions/mcp/tools.ts:1-53`、`listing.ts:45-66`
- 风险分类：`src/main/services/agent/toolPolicy.ts:65-75,207-220`
- 策略判定与 grant 归一化：`src/shared/aiBehavior.ts:31-36,114-128,152-166`
- 审批主流程：`src/main/services/agent/chatTools.ts:142-225`、`src/main/services/agent/chat.ts:633-733,822-851`
- 聊天 IPC 授权：`src/main/ipc/handlers/chat.ts:50,64-138,150-198,200-260,242-251`
- 渲染层策略收窄：`src/main/services/agent/chatOptions.ts:42-47,75-79`
- 自动化：`src/main/services/automation/agentTasks.ts:122-146,148-223,320-374`、`src/shared/taskSchedule.ts:307`
- 直接执行入口：`src/main/ipc/handlers/extensions.ts:115-117`、`src/main/services/extensions/skills/execution.ts:27-47`
- 提示注入：`src/main/services/agent/promptSafety.ts:1-68`
- 客户端审计：`src/main/services/extensions/mcpAudit.ts:7-38,82-121`
- 本机 MCP Server 网关：`src/main/services/servers/mcpServer.ts:84-114,260-274,317-336,572-615`、`src/shared/mcpServer.ts:382-397`
- 相关测试：`tests/mcp.spec.ts`、`src/main/services/extensions/mcpAudit.spec.ts`、`src/main/services/agent/toolPolicy.spec.ts`、`agentLoop.spec.ts`、`promptSafety.spec.ts`、`src/shared/agentEval.spec.ts`、`src/shared/aiBehavior.spec.ts`、`src/shared/aiLocal.spec.ts`、`src/main/services/automation/agentTasks.spec.ts`、`src/shared/mcpServer.spec.ts`
