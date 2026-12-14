# ADR 0002：工具页与模块的插件化模块注册表

- 状态：已采纳；内置工具模块、生命周期、插件模块协议与声明式交互 UI 宿主已落地
- 日期：2026-12-15
- 适用范围：所有工具页、导航入口、渲染路由与后续后端模块注册

## 背景

工具页的导航元数据集中在 `shared/navTools.ts`，路由集中在 `renderer/router/routes.ts`，主进程 IPC 集中在 `main/ipc/index.ts`。每增加一个工具都要同时改多个中心文件，页面与后端能力无法以统一模块边界安装、启停或被第三方贡献。

## 决策

### 模块契约

- 每个工具模块拥有一个 shared 清单（`src/shared/toolModules/<id>.ts`），声明 `id`、`path`、`routeName`、展示名称、描述、关键词、图标、菜单组、托盘组与快捷键；清单是导航与路由的**唯一来源**。
- 渲染层在 `views/<domain>/module.ts` 声明 `moduleId` 与异步 `loadView`；`router/routes.ts` 通过 `import.meta.glob` 汇总，不再逐页手写路由。
- 主进程模块在 `src/main/toolModules/<id>` 声明后端 IPC/能力/Skill 注册，并由模块宿主统一装载；跨模块核心服务保留在 host。
- 模块支持启停与依赖声明；禁用模块后其导航、路由与后端入口一并撤下。首期先统一页面注册，启停生命周期由后续阶段迁移。
- 模块启停状态由 `app.disabled_modules` 持久化；核心模块（首页、市场、设置）不可禁用，声明了 `dependencies` 的模块要求依赖处于启用状态，禁用被依赖模块前必须先禁用依赖方。

### 边界

- 渲染层不执行第三方插件代码；第三方插件继续通过现有声明式贡献点（技能、命令、面板、Provider、沙箱动作、连接器等）接入。第三方工具页在具备沙箱化模块宿主前不进入核心路由。
- 能力元数据、Skill、CLI 与 MCP 入口最终由模块清单/模块注册表派生；当前能力清单与内置技能执行器仍可保留，但不能再新增平行入口。
- 核心 host 保留窗口、设置、扩展管理/市场、配置、更新、通知、存储与安全基础设施；工具页与领域模块不直接依赖中心路由表。

## 兼容性

- `shared/navTools.ts` 继续导出 `tools` 与现存查询函数，但内容由模块清单派生，已有调用方无需修改。
- `renderer/router/routes.ts` 继续导出 `routes`，route name、meta 与组件行为保持兼容。
- 阶段一已覆盖全部既有页面模块（初始 34 个，加入插件模块页后共 35 个）；新增页面必须同时提供 shared 清单、`views/<domain>/module.ts` 与 `main/toolModules/<id>.ts`（无主进程能力时只需空模块条目）。
- 阶段二把按页面归属的 IPC handler 组迁入模块；`main/ipc/index.ts` 仅保留 host 级 handler，并通过主进程模块注册器装载工具域 handler。20 个页面模块已拥有主进程 IPC 组（含 chat / memory / recipes / sql-generator / system-tools / file-manager 的拆分）；跨页面共享的 AI、通用文件 API（SQL 文件与剪贴板）、草稿、片段与系统存储/备份基础设施暂留 host，后续按依赖拆出。
- 模块清单可声明 `dependencies`，当前已登记 chat → http-client、sql-generator → file-manager、markdown-editor / template-center → image-hosting；启停生命周期将按此校验依赖。
- 能力元数据已由工具模块的 `capabilities` 字段贡献，`shared/capabilities.ts` 负责汇总与排序；CLI/MCP 元数据与能力入口仍保持兼容。
- 内置技能通过模块清单的 `skills` 字段声明归属；所属模块全部停用后，技能列表、工具定义与执行入口同步撤下，多模块共有的技能（如 `toolbox`）在任一归属模块启用时保持可用。
- 能力的 `moduleId` 来自模块清单；停用模块后，能力清单、CLI 能力命令与 MCP 能力元数据同步过滤。

## 迁移顺序

1. 页面注册中心化：导航、路由、视图 sidecar 与守卫测试（已完成）。
2. 主进程模块宿主：IPC、能力、Skill、CLI/MCP 贡献迁移；核心跨模块服务分层（已完成：35 个主进程模块 sidecar、20 个页面域模块 handler 组、依赖声明、7 项能力、14 个归属技能与 CLI/MCP 能力过滤已迁入；app/window/files/ai/drafts/snippets/appearance/extensions/notifications/system/teamShare/work/workOutputs 作为 host 基础设施保留）。
3. 模块启停、依赖与持久化配置；禁用模块时的路由/IPC 撤销与 UI 反馈（已完成）。
4. 第三方模块协议与安全宿主：只开放经过权限校验的声明式贡献，不直接执行不可信渲染代码（已完成只读面板与声明式交互 UI；后续可按需扩展沙箱化自定义组件）。

### 生命周期实现

- 主进程模块宿主按 `app.disabled_modules` 跳过被禁用模块的 IPC 注册；配置保存后增量移除或重新注册对应 channel，再广播 `configChanged`。
- 渲染进程在挂载前读取配置并同步禁用集合；侧栏、首页、分屏、全局搜索与路由守卫按该集合过滤，当前路由被禁用时自动回到首页。
- 设置 → 工具模块提供启停开关；启用模块会自动恢复其依赖链，禁用被依赖模块时给出依赖方警告并拒绝保存。核心模块不进入可禁用列表。
- 该阶段的检查：`configValidation.spec.ts`（模块 id、核心模块与依赖）、`shared/tools.spec.ts`（集合过滤）、`ipcRegistration.spec.ts`（channel 撤销/恢复）、`e2e-smoke.ts`（设置页模块开关、禁用后路由撤销）。

### 第三方模块协议与安全宿主

- 插件 API v3 新增 `modules` 贡献点与 `modules` 权限：模块必须引用同一插件已声明的 `panels`，最多 8 个；模块只能声明 `id`、`title`、`description`、`panelId`、`keywords`，不包含 HTML、脚本或组件路径。
- 宿主新增 `插件模块` 工具页（`/plugin-modules`）与只读模块页面（`/plugin-module/:plugin/:module`）；页面使用既有 Markdown 渲染器渲染面板内容，不执行插件渲染代码。
- 插件停用后，其模块从「插件模块」列表与全局搜索中消失；直接访问页面也会因插件未启用而显示不可用。模块安装与启用仍复用现有插件权限、安装预览与生命周期边界。
- 用户可在设置 → 工具模块中按 `plugin/module` 键单独停用插件模块，配置持久化在 `app.disabled_plugin_modules`；停用后列表、全局搜索与直接路由同步不可用，直接访问会提示到设置中重新启用。
- 插件 API v4 进一步允许模块的 `ui` 声明式界面：宿主渲染受控表单、文本、警告、分隔线、递归分组、2–3 列布局、多步骤表单与按钮节点；任意节点可按当前输入值声明条件显示（支持 `all` / `any` 组合），隐藏字段不参与校验；按钮可条件禁用，并支持复制、执行当前插件的已安装技能、调用当前插件已声明的沙箱动作并传入表单文本，以及重置表单；技能与沙箱动作仍受授权与沙箱约束。输入字段支持长度、数值范围与受控格式（邮箱/URL/整数）校验，结果可以纯文本或安全 Markdown 呈现。`html` 节点还受高风险 `html` 权限约束，宿主先剥离脚本、框架、表单与危险属性，再放入无脚本、无网络、不可交互且带严格 CSP 的 iframe 只读展示。

## 守卫

- `src/shared/toolModules/index.spec.ts`：清单唯一性、导航派生一致性。
- `src/renderer/src/router/routes.spec.ts`：每个清单都有路由与可加载视图。
