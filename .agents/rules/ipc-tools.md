# IPC 契约与工具注册

## IPC 契约流程

新功能必须四处同步，缺一不可（`tests/ipcContract.spec.ts` 会校验）：

1. `src/shared/ipc.ts`：新增 channel + method（通道名在 `IPC_CHANNELS`，方法名在 `IPC_METHODS`）
2. `src/main/ipc/`：注册 handler（按域分文件）
3. `src/preload/`：暴露桥接（由 shared 契约自动生成）
4. `src/renderer/src/ipc/`：新增 IPC 包装

通道名必须来自 `IPC_CHANNELS`，渲染层只能经 `@/ipc` 调用，禁止手写字符串或直接访问 `ipcRenderer`。`tests/ipcRegistration.spec.ts` 覆盖注册完整性。

### ipc / api / main.ipc 边界

`renderer/src/ipc/` 是渲染进程的 IPC 调用门面——契约来自 `src/shared/ipc.ts`，`preload` 生成 `window.electronAPI`，`ipc/index.ts` 统一 try/catch、失败回退与 Web 降级；`api/` 只允许 HTTP（`api/client.ts` 统一 fetch、超时、错误码），不得调用 store/router/electronAPI；`main/ipc/` 是主进程特权实现——按域注册 handler，`isTrustedSenderFrame` 校验来源，统一返回 `{ __ipc, ok, data | error }`，实际工作委托给 `services/`。

**判定标准**：需要 Node.js / 系统级权限的能力必须走 IPC（shared 契约 + main handler + `@/ipc` 包装）；纯浏览器能力在渲染层就地实现，不进 `ipc/` 或 `api/`。

## 工具注册流程

新增工具页 = 视图组件 + 路由 + `src/shared/navTools.ts` 注册项（含 `menuGroup`，需要托盘入口加 `trayGroup`）。注册表驱动侧边栏、应用菜单、托盘菜单、首页与 Ctrl/Cmd+K 全局搜索（当前 32 个可见条目；组 `primary | file | dev | content | system | extensions | settings`，托盘组 `top | tools`），禁止绕过注册表硬编码入口。

### 三个「工具」概念不可混用

| 概念             | 定义位置                                                                 | 含义                                                                                |
| ---------------- | ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| 导航工具 navTool | `src/shared/navTools.ts`                                                 | 用户可见的功能页面入口（侧边栏/菜单/托盘/搜索），不参与 AI 调用                     |
| 技能 skill       | `src/main/skills/builtin/*/skill.json` + `services/extensions/skills/index.ts` | 提供给 AI 的工具能力（内置 + 安装 + 市场），源码 `handler.ts` 构建为 `handler.js` 执行 |
| AI 工具 aiTool   | `services/agent/chat.ts` 组装、`services/agent/toolPolicy.ts` 分级       | 一轮对话中模型可调用的函数（含 MCP 工具 `mcp__server__tool`），受审批与结果预算约束 |

新增用户页面改 `navTools.ts`；新增 AI 能力改 skill；两者都不允许在对方注册表里挂条目。技能自身的编写规范见 [src/main/skills/AGENTS.md](../../src/main/skills/AGENTS.md)。

### 侧栏置顶

侧栏置顶由 `app.pinned_tools` 持久化（`shared/navTools.ts` 的 `normalizePinnedTools` / `PINNED_TOOLS_MAX = 8`）：只有 `isPinnableTool` 的页面可置顶（排除首页、设置页、隐藏项与扩展分组），`AppShell` 首段渲染「已置顶」，折叠或窄栏时隐藏置顶按钮；新增页面无需额外登记即可被置顶。
