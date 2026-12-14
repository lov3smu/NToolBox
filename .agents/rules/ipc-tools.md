# IPC 契约与工具注册

## IPC 契约流程

新功能必须四处同步，缺一不可（`tests/ipcContract.spec.ts` / `tests/ipcBridge.spec.ts` 会校验）：

1. `src/shared/ipc/<host|module>/<domain>.ts`：新增 channel + method fallback，并在 `compatOrder.ts` 对应名称数组末尾登记顺序；新增 owner 域时同步 `src/shared/ipc/domains.ts`
2. `src/main/ipc/`：注册 handler（按域分文件）
3. `src/preload/`：暴露桥接（运行时遍历 shared 契约的 `IPC_METHODS` / `IPC_LISTENERS` 生成；不是独立 codegen 文件）
4. `src/renderer/src/ipc/`：新增 IPC 包装（调用函数运行时生成；当前仍需把方法/监听器名加入 `index.ts` 的显式导出清单）

`src/shared/ipc.ts` 是兼容聚合 barrel，只保留 `IPC_CHANNELS` / `IPC_METHODS` / `IPC_EVENTS` / `IPC_LISTENERS` 四个导出；聚合顺序由 `src/shared/ipc/compatOrder.ts` 的四个名称数组固定。域片段类型与聚合器在 `src/shared/ipc/core.ts`，域文件只允许依赖该 core。事件和监听器同样落在所属域文件，跨域事件放 `src/shared/ipc/common.ts`；新增事件/监听器时也要登记到 `compatOrder.ts` 的 `events` / `listeners`。

通道名必须来自 `IPC_CHANNELS`，渲染层只能经 `@/ipc` 调用，禁止手写字符串或直接访问 `ipcRenderer`。`tests/ipcRegistration.spec.ts` 覆盖注册完整性。

当前 IPC 域归属、完整映射与生成链路见 [IPC 域归属与生成链路图](../../docs/architecture/ipc-domain-map.md)。`tests/ipcBridge.spec.ts` 守护 preload/renderer 桥接键集合与调用通道，`tests/ipcContract.spec.ts` 守护域聚合、顺序清单、冻结与域依赖；新增 IPC 时保持这些守卫通过。

原生对话框（打开目录/保存文件/确认框）一律用 `getDialogParentWindow(event)` 挂在发起调用的窗口上；模型或独立设置窗口发起的操作不能借主窗口作为父窗口把主窗口及其当前页面带到前台。

### ipc / api / main.ipc 边界

`renderer/src/ipc/` 是渲染进程的 IPC 调用门面——契约来自 `src/shared/ipc/` 域文件并经由 `src/shared/ipc.ts` 聚合导出，`preload` 生成 `window.electronAPI`，`ipc/index.ts` 统一 try/catch、失败回退与 Web 降级；`api/` 只允许 HTTP（`api/client.ts` 统一 fetch、超时、错误码），不得调用 store/router/electronAPI；`main/ipc/` 是主进程特权实现——按域注册 handler，`isTrustedSenderFrame` 校验来源，统一返回 `{ __ipc, ok, data | error }`，实际工作委托给 `services/`。

**判定标准**：需要 Node.js / 系统级权限的能力必须走 IPC（shared 契约 + main handler + `@/ipc` 包装）；纯浏览器能力在渲染层就地实现，不进 `ipc/` 或 `api/`。

## 工具注册流程

新增工具页 = `src/shared/toolModules/<id>.ts` 模块清单 + `views/<domain>/index.vue` + 同目录 `module.ts`（声明 `moduleId` 与异步 `loadView`）+ `src/main/toolModules/<id>.ts` 主进程 sidecar（无 IPC 时只需空模块条目）。清单含 `menuGroup`，需要托盘入口加 `trayGroup`；导航与路由由模块注册表自动派生，不再修改 `navTools.ts` 的数组或 `router/routes.ts` 的逐页路由。注册表驱动侧边栏、应用菜单、托盘菜单、首页与 Ctrl/Cmd+K 全局搜索（组 `primary | file | dev | content | system | extensions | settings`，托盘组 `top | tools`），禁止绕过注册表硬编码入口（见 [ADR 0002](../../docs/adr/0002-tool-module-registry.md)）。

- 可用 `npm run scaffold:module -- <id> [--name ...] [--route ...] [--domain ...] [--group ...] [--force]`（或 `ntb-module`）生成最小 ToolModule：shared 清单与契约 spec、renderer `index.vue`/`module.ts`/README、main sidecar；默认非 core、无 IPC/技能/能力，不生成任意插件运行时代码。生成器不自动修改注册表，需按 stdout/README 中提示在 `shared/toolModules/index.ts` 与 `main/toolModules/index.ts` 登记；写入前校验仓库根、id/route/domain、符号链接逃逸与覆盖冲突，`--force` 不允许覆盖无关视图文件或其它模块身份。安全性、验证范围与残留见 [DX-01 报告](../../docs/engineering-baselines/tool-module-scaffold.md)。

主进程注册：页面域 IPC handler 组由 `src/main/toolModules/<id>.ts` 的 `registerIpc` 注册，`main/ipc/index.ts` 只保留 host 级 handler 并统一调用 `setupModuleRuntime`（模块启停由 `applyModuleStates` 处理）；不得同时在两处注册同一 channel。

模块生命周期：`app.disabled_modules` 是唯一启停来源；主进程由 `main/ipc/moduleRuntime.ts` 负责按模块撤销/重新注册 channel，渲染层由 `composables/toolModuleState.ts` 过滤导航、首页、分屏、搜索与路由。新增模块若被核心服务或其它模块依赖，必须在清单 `dependencies` 中声明，不能靠 UI 单边隐藏。

### 三个「工具」概念不可混用

| 概念             | 定义位置                                                                       | 含义                                                                                   |
| ---------------- | ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------- |
| 导航工具 navTool | `src/shared/toolModules/*`（由 `navTools.ts` 派生）                            | 用户可见的功能页面入口（侧边栏/菜单/托盘/搜索），不参与 AI 调用                        |
| 技能 skill       | `src/main/skills/builtin/*/skill.json` + `services/extensions/skills/index.ts` | 提供给 AI 的工具能力（内置 + 安装 + 市场），源码 `handler.ts` 构建为 `handler.js` 执行 |
| AI 工具 aiTool   | `services/agent/chat.ts` 组装、`services/agent/toolPolicy.ts` 分级             | 一轮对话中模型可调用的函数（含 MCP 工具 `mcp__server__tool`），受审批与结果预算约束    |

新增用户页面新增模块清单与视图 `module.ts`；新增 AI 能力改 skill；两者都不允许在对方注册表里挂条目。技能自身的编写规范见 [src/main/skills/AGENTS.md](../../src/main/skills/AGENTS.md)。

### 侧栏置顶

侧栏置顶由 `app.pinned_tools` 持久化（`shared/navTools.ts` 的 `normalizePinnedTools` / `PINNED_TOOLS_MAX = 8`）：只有 `isPinnableTool` 的页面可置顶（排除首页、设置页、隐藏项与扩展分组），`AppShell` 首段渲染「已置顶」，折叠或窄栏时隐藏置顶按钮；新增页面无需额外登记即可被置顶。
