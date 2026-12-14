# 插件与扩展

所有扩展服务位于 `services/extensions/`（`skills.ts` / `mcp.ts` 为模块门面）。

## 插件模型

- 插件 = 技能（instructions）+ 连接器（MCP）+ 声明式贡献点，schema 与校验在 `src/shared/pluginBundle.ts`；当前插件 API 为 v4（v1/v2/v3 插件仍可解析；面板/Provider 要求 v2，模块要求 v3，交互界面要求 v4）
- 安装/卸载统一经 `services/extensions/pluginInstaller.ts`，禁止手写落盘逻辑；`extensions/plugins.ts` 维护注册表，`extensions/clawhub.ts` / `extensions/mcpRegistry.ts` 负责远程市场
- 插件安装对话框提供「预览权限」：`pluginInstaller.previewPluginBundleSource` 只解析/下载并校验 `plugin.json`，返回权限、风险与贡献数量，不落盘安装
- 插件记录保存安装时的 npm `registry`（`normalizeRegistry`），检查更新/更新插件优先使用该 registry，而不是回退到公共 npm；本地/GitHub 来源不使用该字段
- 插件生命周期：安装新版本前备份旧技能、连接器与包体；同包更新覆盖并保留原 `enabled` 状态，失败自动回滚到备份；`setPluginEnabled` 同步 `extensions.disabled_skills` 与连接器 `enabled`；`rollbackPlugin` 恢复上一版本后删除备份；`uninstallPlugin` 一并清理技能、连接器、沙箱存储与备份
- 停用插件不得存在执行旁路：`skillsExecute` 对 `disabled_skills` 中的技能直接拒绝，MCP 重载跳过未启用的连接器
- 内置技能可归属工具模块：模块清单 `skills` 字段声明归属；模块停用后技能列表标记 `enabled: false`，工具定义过滤，执行入口返回「所属模块已停用」；多模块共有技能只要任一归属模块启用即保持可用
- 插件记录保存 `connectorStates`：停用时按连接器捕获当前启停状态，重新启用时恢复，不再把所有连接器强行开启；扩展管理 UI 也阻止在插件停用时单独启用其技能
- 更新插件时卸载 manifest 已移除的旧技能；停用插件更新/回滚后新增技能继续写入 `disabled_skills`，回滚前后按恢复版本的启用状态同步技能禁用表；回滚与卸载均经二次确认
- 扩展管理 UI 按 插件/技能/连接器 分类；用户技能覆盖/禁用走 `shared/skillOverrides.ts`
- 只读面板 = `plugin.json` 的 `panels`（`id`、`title`、`description`、`content`，仅 Markdown），需要声明 `panels` 权限；不执行插件代码、不加载外部脚本，最多 8 个、每个内容上限 20000 字符，在扩展管理的插件卡片或全局搜索命令面板中打开。修改面板内容不需要沙箱授权，但清单权限校验与安装/更新流程仍会拦截未声明的 `panels` 权限
- 只读模块 = `plugin.json` 的 `modules`（`id`、`title`、`description`、`panelId`、`keywords`），引用同一插件已声明的面板；需要 `modules` 权限与 `apiVersion >= 3`，最多 8 个。宿主在「插件模块」页列出启用的模块，并通过 `/plugin-module/:plugin/:module` 渲染面板 Markdown；不执行插件代码、不加载不可信渲染组件。插件停用后模块入口与页面内容同步不可用；模块页面可通过全局搜索命令面板打开。用户还可在设置 → 工具模块中按 `plugin/module` 键单独停用插件模块（`app.disabled_plugin_modules`，id 前缀 `plugin/module` 由 `src/shared/pluginModules.ts` 归一化）：停用后列表、搜索与直接路由同步不可用，页面提示在设置中重新启用
- 交互模块 UI = 模块的 `ui` 声明（最多 64 个节点，`section` / `columns` / `steps` 递归嵌套最多 3 层），支持 heading/text/alert/divider/section/columns/steps/input/select/switch/button/html；需要 `ui` 权限与 `apiVersion >= 4`。输入支持 `minLength` / `maxLength` / `min` / `max` 安全校验规则与宿主提供的 `email` / `url` / `integer` 格式校验，宿主在动作执行前校验并显示错误。任意节点可声明 `when`（`all` / `any` 组合或叶子条件；叶子必填 `input`，`op` 为 `equals` / `notEquals` / `contains` / `greaterThan` / `lessThan` / `isEmpty` / `notEmpty`，按需带 `value`），由宿主按当前输入值计算显隐；隐藏节点不渲染也不参与校验，条件不执行插件代码或表达式。按钮可声明 `disabledWhen` 条件禁用；动作仅支持 `copy`（可带 `{{输入 id}}` 占位符）、`skill`（只能引用当前插件已安装技能，仍走技能授权与沙箱）、`sandbox`（只能引用当前插件已声明的沙箱动作，可把表单文本作为输入传给已审批动作，结果仍按动作声明写剪贴板/通知）与 `reset`（重置当前表单）；`resultFormat` 可取 `text`（默认）或 `markdown`，Markdown 结果由既有安全渲染器渲染。`steps` 提供宿主渲染的多步骤表单（最多 8 步），下一步前只校验当前步骤可见字段。`html` 节点需要高风险 `html` 权限，宿主剥离脚本、meta/base/link、内嵌框架、表单与危险属性后，放入无脚本、无网络、不可交互且带严格 CSP 的沙箱 iframe，仅用于静态 HTML/CSS 展示。模块可只声明 `ui`、只引用 `panelId`，或两者都有。宿主不执行插件渲染代码，输入与结果均在受控组件中呈现
- Provider 预设 = `plugin.json` 的 `providers`（`kind: 'image-host'`，声明 `id`、`name`、`description`、`url`、`field`、`responsePath`、`urlPrefix` 与文档链接），需要声明 `providers` 权限且 `apiVersion` 至少为 2；只接受内置自定义 HTTP 上传器可解释的声明式字段，不执行插件代码、不注册新的上传实现。最大 8 个；设置 → 图床配置的「插件图床 Provider」区域会把这些预设填入内置自定义 HTTP 表单，仍需用户检查并保存
- 示例插件位于 `resources/plugin-samples/readonly-panel/`（只读面板）、`resources/plugin-samples/image-host-provider/`（Provider 预设）、`resources/plugin-samples/readonly-module/`（只读模块）、`resources/plugin-samples/interactive-module/`（声明式交互模块）与 `resources/plugin-samples/sandboxed-html-module/`（沙箱静态 HTML 组件），均可手动安装验收
- 帮助菜单「插件开发说明」（原生 Help 菜单与标题栏 Help 菜单）打开应用内帮助页 `/help/plugin-development`，正文来自 `resources/help/plugin-development.md`；插件协议变化时同步更新该文档
- 新增插件类型必须同步更新 schema、校验、测试与扩展管理界面

## 技能授权与沙箱

- 第三方技能脚本执行前必须经原生弹窗显式授权（`extensions/skillApproval.ts`，按脚本 SHA-256 哈希记录在 `skill-approvals.json`，脚本更新后重新询问）；`skillsApproval` / `skillsApprove` 提供状态查询与授权，内置技能无需授权
- 授权后默认在 `extensions/skillSandbox.ts` 子进程沙箱中运行：Node `--permission` 仅允许读取技能目录、写入工作区与独立沙箱临时目录，禁止子进程；handler 仅支持自包含脚本（含相对导入/`require` 时**失败关闭**并报错，不回退内联），上下文中 database/snapshots/runChat 等能力在沙箱内不可用；`skill.json` 设 `"sandbox": "inline"` 或环境变量 `NTB_SKILL_SANDBOX=off` 可显式关闭
- 凭据脱敏：`shared/secrets.ts` 对 AI 密钥、图床 secret 字段（password 与自定义 Headers）与 MCP `env`/`headers` 统一 `SECRET_MASK`；保存时 `restoreMasked*` 回填已存密钥；MCP 连接器改名由设置面板携带 `previousName`，主进程据此恢复原密钥

## 沙箱动作（声明式）

- 沙箱动作 = `plugin.json` 的 `sandbox.actions` 声明式能力（toolbox / http / storage），规范化与权限派生在 `shared/pluginSandbox.ts`，执行在 `services/extensions/pluginSandbox.ts`：不运行插件代码、不引入新依赖，HTTP 仅允许声明主机（含重定向校验），存储按插件隔离并限额；首次运行按 manifest 哈希弹窗确认权限，授权记录写入注册表，卸载时清理本地数据
- 动作结果发送到剪贴板或系统通知；UI 在扩展管理卡片与 Ctrl/Cmd+K 命令面板呈现

## 连接器（MCP 客户端）

- 传输支持 `stdio | http | sse`（`shared/mcp.ts` 的 `MCP_TRANSPORTS`，`streamable-http` / `http-sse` 等写法归一化）；HTTP/SSE 请求走 `netFetch`（代理与自定义 header 生效），SSE 先等待 `endpoint` 事件再回传消息，连接中断触发重连提示
- MCP 工具调用审计写入数据目录 `mcp/audit.jsonl`（`extensions/mcpAudit.ts`，最多 500 条，仅记录参数键名不记录取值，文件 0600）；查看与清空经 `mcpAudit` / `mcpAuditClear` IPC
- 风险与授权：所有 `mcp__*` 工具统一按 destructive 处理（不信任服务端 `readOnlyHint`）；只有主进程 Agent 审批通过的 runtime/工具名才获得执行信号（`skills/mcpExecution.ts` WeakMap），直接执行路径（`skills-execute` IPC、`custom_tools`、CLI）不得绕过。`allow_session` 仅为本次运行，`allow_always` 写 `ai.agent.mcp_tool_grants`；细节及残留见 [MCP-02 报告](../../docs/engineering-baselines/mcp-security-hardening.md)
- 连接启用状态仍以 `extensions.mcp_servers[].enabled` 为唯一事实源；reload/禁用会停止客户端并清空工具索引，`callTool` 前再次校验 status/toolIndex。服务端工具描述/参数 schema 仍属外部输入，不能作为降低审批的依据，也不得让其覆盖系统提示/审批规则

## MCP Server（对 AI 客户端提供本应用工具）

- `services/servers/mcpServer.ts` 通过 loopback HTTP JSON-RPC 提供内置只读工具（`POST /mcp`，协议 `2025-03-26`，2 MB 请求体上限，拒绝任何 Origin，Bearer token 存数据目录 `mcp-server.json` 0600）
- 工具目录与默认值在 `shared/mcpServer.ts`（9 个 `ntb_*` 工具，默认端口 39217）；数据库工具只打开已保存连接的只读模式
- 网关默认只读；`allow_write` 放行写操作，但仍拒绝 destructive 风险（文件删除、命令执行等），必须同时开启 `allow_destructive`；破坏性自定义工具因此多一道显式开关，UI 在 `McpServerPanel` 中默认关闭并随 `allow_write` 联动
- `custom_tools` 如将 `skill` 指向 `mcp__*`，经 `executeSkill` 时因缺少 Agent 审批信号被执行层拒绝；不要新增绕过路径（是否在配置层禁止仍是后续选项）
- `applyMcpServerConfig()` 在启动与每次配置保存后执行；UI 在 扩展管理 → 连接器 → `McpServerPanel`

## 技能编写

内置/用户技能的目录结构、`skill.json` 字段、handler 约定与加载规则见 [src/main/skills/AGENTS.md](../../src/main/skills/AGENTS.md)。
