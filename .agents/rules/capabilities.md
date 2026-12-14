# 能力清单与入口绑定

## 唯一来源

- 能力元数据由 `src/shared/toolModules/<id>.ts` 的 `capabilities` 字段贡献，`src/shared/capabilities.ts` 汇总、按 `order` 排序并冻结：`id`、`title`、`description`、`group`、`risk` 与 `surfaces`（`page` / `skill` / `cli` / `mcp`）。
- 当前覆盖 codec、text、regex、diff、timestamp、json、yaml 七个纯读取能力，均已随所属工具模块声明。
- `CAPABILITIES` 在汇总时写入 `moduleId`；`listCapabilities` / `getCapability` / `getCapabilityByCliCommand` / `getCapabilityMcpMetadata` 接受禁用模块列表，模块停用后对应能力与 CLI/MCP 元数据不再暴露。
- 能力清单只做**元数据与入口绑定**；执行仍由 `src/main/skills/builtin/*` 的内置技能 handler 完成，禁止另建第二套执行器。
- AI 参数 Schema 仍以 `skill.json` 为准；能力清单的 action 绑定必须与技能清单一致。

## 入口约束

- CLI 命令由清单的 `cli.command` 派生（`services/capabilities/cliAdapter.ts`）；适配器只负责参数校验，技能名与 action 从清单 `surfaces.skill` 构造 `skillCommand`，保持既有 CLI 输出结构。`cli.usage` 是帮助文本的来源。
- 工具页路径必须与 `src/shared/navTools.ts` 的同名工具路径及 `menuGroup` 一致。
- MCP 绑定必须是 `src/shared/mcpServer.ts` 中实际存在的工具名。
- `services/servers/cliServer.ts` 的 `status` 元数据输出 CLI 能力清单；`bin/ntb-cli.mjs help` 在主进程运行时读取该元数据生成能力命令帮助，未运行时回退本地静态帮助。
- MCP 工具搜索结果与 `ntb_tool_describe` 通过 `getCapabilityMcpMetadata` 附带能力元数据（id、标题、描述、风险），搜索也会匹配能力标题与描述。
- 新增能力或修改入口时，必须同步多个暴露面并更新 `tests/capabilitySurfaces.spec.ts` 与 `cliServer.spec.ts` 的覆盖断言；不得只在单个入口硬编码。

## 风险等级

- `risk` 取 `read | write | external | destructive`；当前七个能力均为 `read`。
- 新增写操作或外部访问能力时，必须在能力清单中声明风险，并明确其审批与权限归属；不要绕过 `classifyToolRisk` 或技能沙箱。

## 校验

- `src/shared/capabilities.spec.ts`：唯一性、字段自洽与查询函数。
- `tests/capabilitySurfaces.spec.ts`：技能清单、导航组、MCP 工具的一致性。
- `src/main/services/servers/cliServer.spec.ts`：CLI 命令由能力清单驱动。
