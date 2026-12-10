# 插件与扩展

所有扩展服务位于 `services/extensions/`（`skills.ts` / `mcp.ts` 为模块门面）。

## 插件模型

- 插件 = 技能（instructions）+ 连接器（MCP），schema 与校验在 `src/shared/pluginBundle.ts`
- 安装/卸载统一经 `services/extensions/pluginInstaller.ts`，禁止手写落盘逻辑；`extensions/plugins.ts` 维护注册表，`extensions/clawhub.ts` / `extensions/mcpRegistry.ts` 负责远程市场
- 插件生命周期：安装新版本前备份旧技能、连接器与包体；同包更新覆盖并保留原 `enabled` 状态，失败自动回滚到备份；`setPluginEnabled` 同步 `extensions.disabled_skills` 与连接器 `enabled`；`rollbackPlugin` 恢复上一版本后删除备份；`uninstallPlugin` 一并清理技能、连接器、沙箱存储与备份
- 停用插件不得存在执行旁路：`skillsExecute` 对 `disabled_skills` 中的技能直接拒绝，MCP 重载跳过未启用的连接器
- 扩展管理 UI 按 插件/技能/连接器 分类；用户技能覆盖/禁用走 `shared/skillOverrides.ts`
- 新增插件类型必须同步更新 schema、校验、测试与扩展管理界面

## 技能授权与沙箱

- 第三方技能脚本执行前必须经原生弹窗显式授权（`extensions/skillApproval.ts`，按脚本 SHA-256 哈希记录在 `skill-approvals.json`，脚本更新后重新询问）；`skillsApproval` / `skillsApprove` 提供状态查询与授权，内置技能无需授权
- 授权后默认在 `extensions/skillSandbox.ts` 子进程沙箱中运行：Node `--permission` 仅允许读取技能目录、写入工作区与独立沙箱临时目录，禁止子进程；handler 仅支持自包含脚本（含相对导入/`require` 时**失败关闭**并报错，不回退内联），上下文中 database/snapshots/runChat 等能力在沙箱内不可用；`skill.json` 设 `"sandbox": "inline"` 或环境变量 `NTB_SKILL_SANDBOX=off` 可显式关闭
- 凭据脱敏：`shared/secrets.ts` 对 AI 密钥、图床 password 字段与 MCP `env`/`headers` 统一 `SECRET_MASK`；保存时 `restoreMasked*` 回填已存密钥

## 沙箱动作（声明式）

- 沙箱动作 = `plugin.json` 的 `sandbox.actions` 声明式能力（toolbox / http / storage），规范化与权限派生在 `shared/pluginSandbox.ts`，执行在 `services/extensions/pluginSandbox.ts`：不运行插件代码、不引入新依赖，HTTP 仅允许声明主机（含重定向校验），存储按插件隔离并限额；首次运行按 manifest 哈希弹窗确认权限，授权记录写入注册表，卸载时清理本地数据
- 动作结果发送到剪贴板或系统通知；UI 在扩展管理卡片与 Ctrl/Cmd+K 命令面板呈现

## 连接器（MCP 客户端）

- 传输支持 `stdio | http | sse`（`shared/mcp.ts` 的 `MCP_TRANSPORTS`，`streamable-http` / `http-sse` 等写法归一化）；HTTP/SSE 请求走 `netFetch`（代理与自定义 header 生效），SSE 先等待 `endpoint` 事件再回传消息，连接中断触发重连提示
- MCP 工具调用审计写入数据目录 `mcp/audit.jsonl`（`extensions/mcpAudit.ts`，最多 500 条，仅记录参数键名不记录取值，文件 0600）；查看与清空经 `mcpAudit` / `mcpAuditClear` IPC

## MCP Server（对 AI 客户端提供本应用工具）

- `services/servers/mcpServer.ts` 通过 loopback HTTP JSON-RPC 提供内置只读工具（`POST /mcp`，协议 `2025-03-26`，2 MB 请求体上限，拒绝任何 Origin，Bearer token 存数据目录 `mcp-server.json` 0600）
- 工具目录与默认值在 `shared/mcpServer.ts`（9 个 `ntb_*` 工具，默认端口 39217）；数据库工具只打开已保存连接的只读模式
- `applyMcpServerConfig()` 在启动与每次配置保存后执行；UI 在 扩展管理 → 连接器 → `McpServerPanel`

## 技能编写

内置/用户技能的目录结构、`skill.json` 字段、handler 约定与加载规则见 [src/main/skills/AGENTS.md](../../src/main/skills/AGENTS.md)。
