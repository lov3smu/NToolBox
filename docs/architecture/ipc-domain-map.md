# IPC 域归属与生成链路图（IPC-01）

> 任务：IPC-01　｜　日期：2026-12-18　｜　状态：Done　｜　类型：Architecture（审计，不改运行时代码）
>
> 关联：[工程演进执行任务清单](../engineering-execution-plan.md)　｜　[工程演进路线图](../engineering-evolution.md)　｜　[完整通道总表](./ipc-channel-map.md)
>
> 后续状态（2026-12-18）：IPC-02 已实施域拆分与关键守卫补齐。契约定义位于 `src/shared/ipc/{host,module}/<domain>.ts` 与 `common.ts`；`core.ts` 提供共享片段类型/聚合器，`compatOrder.ts` 保持四个聚合出口的既有顺序，`domains.ts` 为域注册表，`src/shared/ipc.ts` 保留四个兼容聚合导出。本报告正文保留 IPC-01 时点的基线与发现（其中的“尚无守卫”等表述已由 IPC-02 完成）；实现与验证以[执行任务清单](../engineering-execution-plan.md)的 IPC-02 当前实现记录为准。
>
> 后续状态（2026-12-23）：SET-06 为设置窗口关闭握手新增 `settingsCloseRequested`（channel `settings-close-requested`）与 `onSettingsCloseRequested`，追加到 `compatOrder` 事件/监听器末尾。本报告正文的统计与表格已同步到当前工作树：契约有 374 个方法通道、19 个事件通道与 19 个监听器，renderer 显式导出 393 项；新增 `module/git`（11）与 `module/workflow`（8）。
>
> 后续状态（2026-12-22，IPC-PERF-01）：`createIpcHandle` 增加 opt-in 主进程指标记录与注入点，仅由 `NTB_IPC_METRICS_FILE` 启用，不新增/重命名 channel 或改变注册入口，契约规模未受指标埋点影响（当前为 374 个方法通道、19 个事件通道与 19 个监听器，renderer 显式导出 393 项）。性能测量结果与口径见 [IPC 基线报告](../engineering-baselines/ipc-performance.md)；本报告正文仍不包含 IPC 性能测量。

## 1. 结论摘要

- `src/shared/ipc.ts` 当前共声明 **374** 个方法通道、**19** 个事件通道和 **19** 个监听器；方法名、通道值、事件值与监听器名均唯一，方法与事件通道值无交叉重合。
- 374 个方法通道由 **36** 个 `register...Handlers` 函数唯一覆盖：13 个 host 常驻函数覆盖 133 个通道；22 个工具模块 owner 通过 23 个注册函数覆盖 241 个通道。`mainToolModules` 共 38 个工具模块，其中 22 个实现 `registerIpc`，其余 16 个没有模块自有 IPC。
- 仓库中**没有独立的 build-time IPC codegen 脚本或生成文件**。“自动生成桥接”当前指 `src/preload/index.ts` 与 `src/renderer/src/ipc/index.ts` 在运行时遍历 `IPC_METHODS` / `IPC_LISTENERS` 来构造桥接函数。preload 没有方法/监听器的显式清单；renderer 另维护一个 **393** 项的显式解构导出清单（374 方法 + 19 监听器），当前完整，但尚无自动化守卫。
- `src/shared/ipc.ts` 当前只导出 4 个运行时聚合常量：`IPC_CHANNELS`、`IPC_METHODS`、`IPC_EVENTS`、`IPC_LISTENERS`。拆分时四者都必须继续作为聚合出口保留；其中 `IPC_METHODS` / `IPC_LISTENERS` 被桥接循环直接消费，`IPC_CHANNELS` / `IPC_EVENTS` 是名称来源并直接供 main / tests 使用。该文件当前没有导出 IPC 请求/响应 payload 类型。
- 35 个 owner 域（13 个 host + 22 个 module）的完整 channel→handler→preload→renderer→owner 映射见[文本附录](./ipc-channel-map.md)。按渠道数量排序，最大的是 `module/database`（68）、`host/app`（43）、`host/extensions`（36）、`module/chat`（32）、`module/template-center`（16）。
- 拆分不能按 handler 文件名或方法名前缀推断 owner：`files.ts` 同时承载 `host/files` 与 `module/file-manager`；`module/template-center` 注册两个 handler 函数；`workOutputsExportShare` 由 `host/team-share` 处理，而其余 `workOutputs*` 在 `host/work-outputs`；`agentTaskStart` / `workspace*` 属 `module/chat`；`host/extensions` 同时覆盖 skills、MCP、plugins 和网络测试。详细证据见第 7 节。

## 2. 范围与口径

- **审计范围**：`src/shared/ipc.ts` 的 JSON-like 契约、`src/main/ipc/index.ts` 与 `handlers/*.ts`、`src/main/ipc/moduleRuntime.ts`、`src/main/toolModules/*.ts`、preload 桥接、renderer IPC 门面及两份 IPC 守卫测试。
- **owner 域**：主进程 handler 的注册归属，不是 renderer 页面或业务消费者的归属。
  - `host/<name>`：由 `src/main/ipc/index.ts` 常驻注册，不由工具模块生命周期移除。
  - `module/<id>`：由 `src/main/toolModules/<id>.ts` 的 `registerIpc` 注册，随模块启用状态通过 `applyModuleStates` 移除/恢复。
- **方法 / 通道**：`IPC_CHANNELS` 的键是方法名，值是发送到主进程的 channel 字符串；方法在 preload 暴露为 `window.electronAPI.<方法名>`，在 renderer 从 `@/ipc` 以同名导出。
- **本报告中的 renderer 映射**：指 `src/renderer/src/ipc/index.ts` 生成的调用门面及其显式导出；不是“哪些页面调用了哪些 channel”的消费方调用图。
- **基准**：2026-12-18 工作树。通道新增、移动或 owner 调整后，应更新本报告和[附录](./ipc-channel-map.md)。
- **不做项**：不拆契约定义，不重命名 channel/method/event，不改变 handler 注册入口、返回结构或运行行为；不包含 IPC 性能测量。

## 3. 生成链路

### 3.1 契约到桥接的总览

```text
src/shared/ipc.ts
├─ IPC_CHANNELS (374) ──────> main handlers: handle(IPC_CHANNELS.<method>, ...) ──> owner 注册
│  └─ IPC_METHODS 构建输入
├─ IPC_METHODS (374: name/channel/fallback)
│  ├─ preload 循环 ──> window.electronAPI[name](...args) ──> ipcRenderer.invoke(channel, ...args)
│  └─ renderer 循环 ──> createInvoker(method) ──> fallback / 错误处理 ──> 显式命名导出
├─ IPC_EVENTS (18) ────────> main: webContents.send / event.sender.send
│  └─ IPC_LISTENERS 构建输入
└─ IPC_LISTENERS (18: name/channel)
   ├─ preload 循环 ──> window.electronAPI[name](callback) ──> ipcRenderer.on(channel, ...)
   └─ renderer 循环 ──> createSubscriber(listener) ──> 显式命名导出
```

方法调用时的实际链路是：

```text
@/ipc.<method>(...args)
  → preload window.electronAPI.<method>(...args)
  → ipcRenderer.invoke(<channel>, ...args)
  → main createIpcHandle 包装器（校验 sender + 统一 envelope）
  → 注册在 register...Handlers 内的 handler → services
  → envelope 返回 preload → preload 解包 → renderer 返回值或 fallback
```

事件推送时的实际链路是：

```text
main: webContents.send(IPC_EVENTS.<event>, payload) 或 event.sender.send(...)
  → preload 的 ipcRenderer.on(channel, listener)
  → window.electronAPI.<onListener>(callback)
  → renderer 订阅回调
```

### 3.2 主进程注册

1. `registerIPCHandlers(ipc, options)` 先创建一个统一的 `createIpcHandle(ipc)`，再顺序调用 13 个 host handler 注册函数（`src/main/ipc/index.ts`）。
2. `setupModuleRuntime(ipc, disabledModules)` 随后遍历 `listMainToolModules()`，对未禁用模块调用各自的 `registerIpc`；每个模块使用独立的 `createIpcHandle`，并记录自己注册的通道。
3. `createIpcHandle` 为每个 `ipcMain.handle` 包一层：只接受 `isTrustedSenderFrame` 认可的发送帧；成功返回 `{ __ipc: true, ok: true, data }`，异常返回 `{ __ipc: true, ok: false, error }`。
4. `applyModuleStates(disabledModules)` 负责后续启用/禁用：移除被禁用模块记录的 channel，或重新注册该模块；host 通道不受这个生命周期影响。`src/main/ipc/handlers/app.ts` 会在配置更新时调用它。
5. 因此“owner 域”必须由**哪个注册函数注册了哪些 channel**决定，而不是由 handler 文件路径、channel 名或 renderer 页面决定。

### 3.3 preload 与 renderer 生成

- **preload** (`src/preload/index.ts`)：导入 `IPC_METHODS` 与 `IPC_LISTENERS`，遍历数组构造 `api`。方法变成 `invoke(channel, args)`；监听器变成 `ipcRenderer.on(channel, ...)` 并返回取消订阅函数。`window.electronAPI` 另有静态的 `platform` 与 `getPathForFile`。
- **renderer** (`src/renderer/src/ipc/index.ts`)：同样导入两个数组，运行时构造 `generated`。`createInvoker` 在桥接缺失时返回 fallback，在调用抛错时记录 `lastIpcError` 并返回 fallback；`createSubscriber` 的订阅函数调用 `bridge[name](callback)`，桥接缺失时返回空函数。文件随后用显式的 `export const { ... } = generated` 导出 393 个名字。
- `src/preload/index.d.ts` 是手写的通用 `ElectronAPI`（`[key: string]: any`），并不从契约生成逐方法类型。
- 现状没有生成脚本把契约写成交付文件；`preload` 与 `renderer` 都是遍历聚合数组的运行时循环。**新增方法/监听器时，preload 会自动出现对应属性；renderer 仍需补齐显式解构导出清单。** 该步骤目前没有测试守卫。

### 3.4 为什么这是“生成链路”

按任务卡术语，把遍历 `IPC_METHODS` / `IPC_LISTENERS` 的两个循环称为运行时桥接生成器。它们只消费聚合数组，因此 IPC-02 只要保留相同的聚合出口和成员，就能保持 preload/renderer 的调用方、桥接行为与现有测试不变。真正需要额外维护的是 renderer 的手写导出清单。

## 4. 契约消费与必须保留的聚合出口

`src/shared/ipc.ts` 当前的全部导出如下（没有其他类型或函数导出）：

| 导出            | 当前形态                                                                                                  | 直接消费方                                                                       | 是否必须保持聚合                             |
| --------------- | --------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | -------------------------------------------- |
| `IPC_CHANNELS`  | 374 项冻结对象：方法名 → channel 字符串                                                                   | main handler 注册、`IPC_METHODS` 构建、契约测试                                  | **是**；handler 直接按方法名取 channel       |
| `IPC_METHODS`   | 374 项冻结数组：`{ name, channel, fallback }`；由显式 `[name, fallback]` 列表与 `IPC_CHANNELS[name]` 组装 | preload 循环、renderer 循环、契约测试；fallback 被 renderer `createInvoker` 使用 | **是**；直接决定桥接函数名与 Web/失败回退值  |
| `IPC_EVENTS`    | 19 项冻结对象：事件键 → event channel                                                                     | main 发送点、`IPC_LISTENERS` 构建、契约测试                                      | **是**；main 以它发送事件                    |
| `IPC_LISTENERS` | 19 项冻结数组：`{ name, channel }`；由事件键名与 `IPC_EVENTS[event]` 组装                                 | preload 循环、renderer 循环、契约测试                                            | **是**；直接决定事件订阅导出名与监听 channel |

补充：

- `IPC_CHANNELS` 与 `IPC_EVENTS` 不只是“名字表”：main 代码直接导入它们来注册 handler / 发送事件。拆分时如果把这两个聚合对象改为按域导出而不再提供原对象，所有 main handler 和事件发送点都会受影响。
- `IPC_METHODS` / `IPC_LISTENERS` 的**顺序**决定了 preload 构造 `window.electronAPI` 属性时的遍历顺序，也决定 renderer 生成对象的遍历顺序。虽然 renderer 的显式导出顺序与契约顺序不一致，但建议 IPC-02 保持四个聚合出口的成员顺序不变，以避免可观察的属性顺序出现无意义波动。
- 当前文件内部有 `API_UNAVAILABLE` 作为 fallback 哨兵；它不导出，不是公共出口。拆分子文件时可以把 fallback 构造移到中性的共享 helper，但必须保持 `fallback` 的值与结构不变。
- 当前没有 IPC 请求/响应 payload 类型放在 `shared/ipc.ts` 中，因此也没有可以沿用的共享类型出口；若 IPC-02 引入类型，它们必须落在明确的共享域文件或中性共享模块中，由 main 与 renderer 共用，不能各自重复定义。

## 5. Owner 域汇总

下表是全部 **33** 个 owner 域的汇总。所有 handler 文件均位于 `src/main/ipc/handlers/`。host owner 的注册入口为 `src/main/ipc/index.ts`；module owner 由 `src/main/toolModules/<id>.ts` 的 `registerIpc` 注册。表格按 host 在前、同 scope 按 owner 名称排序；逐 channel 的完整映射和带文件链接的注册函数见[附录](./ipc-channel-map.md)。

| Owner 域                  | 生命周期         | 注册函数（处理器文件）                                                                                     |  通道数 |
| ------------------------- | ---------------- | ---------------------------------------------------------------------------------------------------------- | ------: |
| `host/ai`                 | host（常驻）     | `registerAiHandlers`（`ai.ts`）                                                                            |      10 |
| `host/app`                | host（常驻）     | `registerAppHandlers`（`app.ts`）                                                                          |      43 |
| `host/appearance`         | host（常驻）     | `registerAppearanceHandlers`（`appearance.ts`）                                                            |       3 |
| `host/drafts`             | host（常驻）     | `registerDraftHandlers`（`drafts.ts`）                                                                     |       4 |
| `host/extensions`         | host（常驻）     | `registerExtensionHandlers`（`extensions.ts`）                                                             |      36 |
| `host/files`              | host（常驻）     | `registerFileHandlers`（`files.ts`）                                                                       |       6 |
| `host/notifications`      | host（常驻）     | `registerNotificationHandlers`（`notifications.ts`）                                                       |       4 |
| `host/snippets`           | host（常驻）     | `registerSnippetHandlers`（`snippets.ts`）                                                                 |       2 |
| `host/system`             | host（常驻）     | `registerSystemHandlers`（`system.ts`）                                                                    |       6 |
| `host/team-share`         | host（常驻）     | `registerTeamShareHandlers`（`teamShare.ts`）                                                              |       7 |
| `host/window`             | host（常驻）     | `registerWindowHandlers`（`window.ts`）                                                                    |       8 |
| `host/work`               | host（常驻）     | `registerWorkHandlers`（`work.ts`）                                                                        |       1 |
| `host/work-outputs`       | host（常驻）     | `registerWorkOutputHandlers`（`workOutputs.ts`）                                                           |       3 |
| `module/activity`         | module（可禁用） | `registerActivityHandlers`（`activity.ts`）                                                                |       2 |
| `module/automation`       | module（可禁用） | `registerAutomationHandlers`（`automation.ts`）                                                            |       4 |
| `module/chat`             | module（可禁用） | `registerChatHandlers`（`chat.ts`）                                                                        |      32 |
| `module/clipboard`        | module（可禁用） | `registerClipboardHandlers`（`clipboard.ts`）                                                              |       8 |
| `module/database`         | module（可禁用） | `registerDatabaseHandlers`（`database.ts`）                                                                |      68 |
| `module/file-manager`     | module（可禁用） | `registerFileManagerHandlers`（`files.ts`）                                                                |       8 |
| `module/git`              | module（可禁用） | `registerGitHandlers`（`git.ts`）                                                                          |      11 |
| `module/http-client`      | module（可禁用） | `registerHttpClientHandlers`（`httpClient.ts`）                                                            |       4 |
| `module/image-hosting`    | module（可禁用） | `registerImageHostHandlers`（`imageHost.ts`）                                                              |       9 |
| `module/image-viewer`     | module（可禁用） | `registerImageViewerHandlers`（`imageViewer.ts`）                                                          |       7 |
| `module/markdown-editor`  | module（可禁用） | `registerMarkdownHandlers`（`markdown.ts`）                                                                |       8 |
| `module/memory`           | module（可禁用） | `registerMemoryHandlers`（`memory.ts`）                                                                    |      11 |
| `module/password-manager` | module（可禁用） | `registerPasswordVaultHandlers`（`passwordVault.ts`）                                                      |       9 |
| `module/profiles`         | module（可禁用） | `registerProfileHandlers`（`profiles.ts`）                                                                 |       7 |
| `module/recipes`          | module（可禁用） | `registerRecipeHandlers`（`recipes.ts`）                                                                   |       1 |
| `module/redis`            | module（可禁用） | `registerRedisHandlers`（`redis.ts`）                                                                      |      12 |
| `module/scheduled-tasks`  | module（可禁用） | `registerScheduledTaskHandlers`（`scheduledTasks.ts`）                                                     |       4 |
| `module/sql-generator`    | module（可禁用） | `registerSqlGeneratorHandlers`（`sqlGenerator.ts`）                                                        |       1 |
| `module/system-tools`     | module（可禁用） | `registerSystemToolsHandlers`（`systemTools.ts`）                                                          |       5 |
| `module/template-center`  | module（可禁用） | `registerSqlTemplateHandlers`（`sqlTemplates.ts`）；`registerEmailTemplateHandlers`（`emailTemplates.ts`） |      16 |
| `module/terminal`         | module（可禁用） | `registerTerminalHandlers`（`terminal.ts`）                                                                |       6 |
| `module/workflow`         | module（可禁用） | `registerWorkflowHandlers`（`workflow.ts`）                                                                |       8 |
| **合计**                  |                  |                                                                                                            | **374** |

## 6. 事件推送通道

`IPC_EVENTS` 有 19 项，`IPC_LISTENERS` 有 19 项。所有事件都有主进程发送点，每个监听器名都在 renderer 显式导出清单中有对应导出。事件不经过 handler 注册，而是由主进程通过 `webContents.send` 或 `event.sender.send` 主动发送；preload 用 `ipcRenderer.on` 注册，renderer 订阅后返回 unsubscribe 函数。下表“发送位置”是 2026-12-18 主进程源码中出现 `IPC_EVENTS.<key>` 的文件。

| 监听器（preload / renderer） | 事件键                 | 事件通道                 | 发送位置                                                                                                                                                     | 相关 owner 域         |
| ---------------------------- | ---------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------- |
| `onChatStreamChunk`          | `chatStreamChunk`      | `chat-stream-chunk`      | `src/main/ipc/handlers/chat.ts`                                                                                                                              | `module/chat`         |
| `onChatStreamEnd`            | `chatStreamEnd`        | `chat-stream-end`        | `src/main/ipc/handlers/chat.ts`                                                                                                                              | `module/chat`         |
| `onChatApprovalRequest`      | `chatApprovalRequest`  | `chat-approval-request`  | `src/main/ipc/handlers/chat.ts`                                                                                                                              | `module/chat`         |
| `onChatApprovalResolved`     | `chatApprovalResolved` | `chat-approval-resolved` | `src/main/ipc/handlers/chat.ts`                                                                                                                              | `module/chat`         |
| `onNavigateTo`               | `navigateTo`           | `navigate-to`            | `src/main/ipc/handlers/app.ts`；`src/main/services/notifications.ts`；`src/main/services/servers/cliServer.ts`；`src/main/ui/menu.ts`；`src/main/ui/tray.ts` | 跨域（多生产者）      |
| `onSettingsTab`              | `settingsTab`          | `settings-tab`           | `src/main/windows/index.ts`                                                                                                                                  | `host/window`         |
| `onShowAbout`                | `showAbout`            | `show-about`             | `src/main/ui/menu.ts`                                                                                                                                        | 菜单/托盘 UI（host）  |
| `onUpdateState`              | `updateState`          | `update-state`           | `src/main/services/updater.ts`                                                                                                                               | `host/app`（updater） |
| `onConfigChanged`            | `configChanged`        | `config-changed`         | `src/main/ipc/handlers/app.ts`                                                                                                                               | `host/app`            |
| `onWindowMaximized`          | `windowMaximized`      | `window-maximized`       | `src/main/windows/index.ts`                                                                                                                                  | `host/window`         |
| `onWindowFullscreen`         | `windowFullscreen`     | `window-fullscreen`      | `src/main/windows/index.ts`                                                                                                                                  | `host/window`         |
| `onClipboardChanged`         | `clipboardChanged`     | `clipboard-changed`      | `src/main/services/clipboard/clipboard.ts`                                                                                                                   | `module/clipboard`    |
| `onNotificationCreated`      | `notificationCreated`  | `notification-created`   | `src/main/services/notifications.ts`                                                                                                                         | `host/notifications`  |
| `onChatSessionsCleared`      | `chatSessionsCleared`  | `chat-sessions-cleared`  | `src/main/ipc/handlers/chat.ts`                                                                                                                              | `module/chat`         |
| `onRedisMessage`             | `redisMessage`         | `redis-message`          | `src/main/services/redis/index.ts`                                                                                                                           | `module/redis`        |
| `onRedisStateChanged`        | `redisStateChanged`    | `redis-state-changed`    | `src/main/services/redis/index.ts`                                                                                                                           | `module/redis`        |
| `onTerminalData`             | `terminalData`         | `terminal-data`          | `src/main/services/terminal/index.ts`                                                                                                                        | `module/terminal`     |
| `onTerminalExit`             | `terminalExit`         | `terminal-exit`          | `src/main/services/terminal/index.ts`                                                                                                                        | `module/terminal`     |

`navigateTo` 不是单 owner 事件，发送方跨 host 业务、通知服务、CLI server、菜单与托盘；IPC-02 不能按单个模块的注册归属把它机械归给某一方，建议保留在中性/常驻事件集合中，并在文档中列明所有发送方。

## 7. 既有守卫、发现与风险

### 7.1 现有测试守卫

| 守卫                            | 已覆盖                                                                                                                                                                                                                                                                                           | 未覆盖                                                                                                           |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| `tests/ipcContract.spec.ts`     | 方法通道值唯一、方法名唯一、方法数等于通道数；每个方法的 channel 等于 `IPC_CHANNELS[name]` 且带 fallback；事件通道值和监听器名唯一、监听器 channel 非空；所有方法 channel 都在 handler 源文件中以 `handle(IPC_CHANNELS.<method>,` 形式出现；preload/renderer 门面不含 channel/event 字符串字面量 | renderer 显式导出清单完整性；preload 实际暴露对象的 key 集合；owner/handler 归属关系；事件与监听器的反向一一对应 |
| `tests/ipcRegistration.spec.ts` | 真实启动后注册的 channel 集合等于契约集合且不重复；统一 envelope 的成功/失败行为；不受信任发送帧被拒绝；窗口控制路由；设置窗口返回路径；`applyModuleStates` 对模块 channel 的移除与恢复                                                                                                          | 契约消费者/owner 的静态一致性；renderer 导出；方法 fallback 的逐值固定（由 `ipcContract` 只检查存在性）          |

另有组件层/结构守卫限制 renderer 只能在 `ipc` 门面访问 `window.electronAPI`，不绕过 `@/ipc` 调用。它保护的是层次，不是契约名字的完整性。

### 7.2 发现与风险

1. **renderer 显式导出清单是手工维护的。** 当前 393 个名字与 374 方法 + 19 监听器的集合完全一致，无缺失、无多余；但该真实清单的排列顺序并不等于契约数组顺序，说明它不是从聚合数组直接“自动导出”的代码。`ipcContract.spec.ts` 不检查这份清单，新增方法/监听器如果漏加导出，现有测试不会失败；依赖它的页面只会在编译期引用缺失名字时才暴露问题。它是 IPC-02 最应补守卫的接缝。
2. **preload 的桥接是动态的，类型声明是通用的。** `window.electronAPI` 的方法/监听器键随 `IPC_METHODS`/`IPC_LISTENERS` 自动出现，无手写清单，因此本身不易漏键；但 `src/preload/index.d.ts` 只有 `[key: string]: any`，没有逐方法签名，也没有专门的 preload 暴露测试。IPC-02 若讨论“preload 生成/一致性测试”，需要明确测试的是运行时 key 集合、类型声明，还是二者都覆盖。
3. **当前没有 build-time codegen。** 现有文档中“preload 自动生成”容易让人误以为存在独立生成文件/脚本；实际是运行时循环。拆分契约时不应把新增 codegen 与“只移动契约定义”混在一起，除非另行评审。
4. **owner 不能从文件名或方法名前推断。**
   - `src/main/ipc/handlers/files.ts` 同时导出 `registerFileManagerHandlers`（`module/file-manager`，8 个通道）和 `registerFileHandlers`（`host/files`，6 个通道）；文件级分组会把它们合并。
   - `src/main/toolModules/template-center.ts` 的 `registerIpc` 同时调用 `registerSqlTemplateHandlers` 与 `registerEmailTemplateHandlers`；同一 owner 有两个注册函数。
   - `workOutputsExportShare` 由 `registerTeamShareHandlers`（`host/team-share`）处理，而 `workOutputsList` / `workOutputsSearch` / `workOutputsGet` 由 `registerWorkOutputHandlers`（`host/work-outputs`）处理。
   - `agentTaskStart`、`workspaceInfo`、`workspaceOpen` 等由 `registerChatHandlers`（`module/chat`）处理。
   - `host/extensions` 的 36 个通道横跨 skills、MCP、plugins、扩展市场和网络测试等子能力。
5. **owner 域大小与生命周期差异明显。** `module/database`（68）与 `host/app`（43）远大于小工具域；`host/app` 混合配置、托管配置、同步、更新、CLI、打开/选择文件和设置窗口控制；`host/extensions` 也是一个复合域。第一次按 owner 拆分可以得到稳定的机械边界，但如果要得到高内聚文件，`host/app`、`host/extensions` 还需要后续子域评估。
6. **38 个工具模块中只有 22 个有模块自有 IPC。** 其余 16 个没有实现 `registerIpc`；如果它们使用 IPC，使用的是 host 或其他模块的通道，因此这些通道不会因该模块被禁用而从主进程移除。IPC-02 拆分必须保持现有 host/module 注册归属，不能为了目录整齐把 host 通道挪进工具模块，或反之。
7. **事件归属与 handler 注册分离。** 事件没有注册函数；`navigateTo` 有多个生产者，`showAbout` 来自菜单 UI，其他事件也来自服务层发送点。事件契约的分域需要单独决定 producers/owner，不能直接套用方法通道表。

### 7.3 文档校正

`.agents/rules/ipc-tools.md` 原文提到 `main/ipc/index.ts` 调用 `registerToolModuleIpc`，当前源码中不存在这个函数；实际是 `registerIPCHandlers` 调用 `setupModuleRuntime`，后续由 `applyModuleStates` 处理模块启停。本次 IPC-01 已将该规则对齐为当前实现，并补上本报告的链接。

## 8. 给 IPC-02 的拆分建议

以下是拆分设计输入，**不是 IPC-01 的实施内容**。

### 8.1 保持兼容的硬约束

- `src/shared/ipc.ts` 继续作为兼容 barrel，保留 `IPC_CHANNELS`、`IPC_METHODS`、`IPC_EVENTS`、`IPC_LISTENERS` 四个聚合导出及其成员：方法名、channel 字符串、fallback 值/结构、事件键值、监听器名与 channel 映射全部不变。
- 建议四个聚合出口的相对顺序也不变，至少不要改变 `IPC_METHODS` / `IPC_LISTENERS` 的顺序；当前 preload 的属性顺序由这两个数组决定。
- 只移动契约定义。不要在同一变更中重命名 channel、搬移 main handler、改变 handler 注册函数、修改返回 envelope、添加新 IPC 或改变 fallback 语义。
- main handler 继续从聚合 `IPC_CHANNELS` 取得 channel，或保持等价导入；这样 `ipcContract` 对 `handle(IPC_CHANNELS.<name>,` 的文本检查仍成立，既有执行行为不变。
- preload / renderer 的两个运行时循环与 renderer 的显式导出清单保持既有名称与行为。

### 8.2 建议的域文件与聚合方式

- 以第 5 节的 **owner 域**为第一层边界，将契约定义为明确子文件；可沿用 `host/` 与 `module/` 两类目录，使每个子文件只拥有一个 owner 归属的方法或事件定义。例如（名称可在 IPC-02 再定）：
  - host 域：`host/app`、`host/extensions`、`host/ai`、`host/files`、`host/window` …；
  - module 域：`module/database`、`module/chat`、`module/template-center` …。
- 每个子文件导出自己的 channel 片段、fallback 条目、必要的事件键/监听器名映射。`src/shared/ipc.ts` 聚合这些片段，统一生成并冻结四个公共出口。
- 聚合时统一校验：方法名与 channel 唯一、方法数等于 channel 数、每个方法都有 fallback、事件值唯一、监听器名唯一、所有域片段可被聚合、聚合结果与 IPC-01 快照一致。不要在各子文件中重复做全局唯一性注册。
- 子文件不得反向导入聚合 barrel；host/module 子契约之间不要互相导入。顺序上让 `shared/ipc.ts` 单向依赖各域文件，域文件只依赖中性的 core/helper（例如 fallback 哨兵或共享类型）即可。
- 当前没有 IPC payload 类型可沿用；如果 IPC-02 需要引入请求/响应类型，共享类型放在域子文件或中性共享模块中，由 main 与 renderer 共同引用，禁止两端各自声明一份。不要通过工具域之间的类型导入制造依赖环。
- 事件定义建议按生产者域拆，`navigateTo` 这类跨域事件放在中性/常驻事件集合，继续由所有发送方使用 `IPC_EVENTS` 聚合出口。
- 可以先从低耦合的小工具域（如 `module/recipes`、`module/activity`）验证聚合模式，再迁移大域；`host/app` 和 `host/extensions` 的进一步子域拆分应作为后续独立评审，不要混入 IPC-02 的第一次机械迁移。
- 由于当前 `shared/ipc.ts` 与 preload/renderer 直接依赖扁平聚合数组，首轮拆分不需要也不应该改变任何调用方的导入方式；`@/ipc` 与 `window.electronAPI` 的公共形状保持不变。

### 8.3 建议增加的守卫

- **聚合等价性**：新增静态检查/单测对照旧契约，断言四个聚合出口的方法名、channel 值、fallback 深度相等、事件/监听器映射与顺序不变。
- **renderer 显式导出完整性**：断言 374 方法名 + 19 监听器名全部是 `src/renderer/src/ipc/index.ts` 的显式导出，且没有多余导出；这是当前最主要的缺口。
- **preload 暴露一致性**：在隔离环境中用 mock 的 `electron` 导入 preload 并捕获 `contextBridge.exposeInMainWorld` 的参数，断言 `window.electronAPI` 的方法与监听器 key 集合与契约一致；或增加等价的静态检查。
- **域依赖方向**：若引入共享类型或域间导出，增加静态扫描禁止子文件导入聚合 barrel、禁止工具域之间互相导入/形成环。
- **owner 生命周期**：如拆分后需要长期确保 host/module 归属不漂移，可增加轻量的静态 owner 映射测试（channel → 注册 owner）；至少应保留 `ipcRegistration` 对实际注册集合的运行时检查。

### 8.4 明确不做

- 不改变现有 channel 字符串、方法名、监听器名、返回结构与 fallback。
- 不搬移 main handler 或工具模块注册入口，不把所有通道改成按模块禁用。
- 不把 IPC 域拆分和 IPC 性能优化、v2 协议、typed IPC 类型体系合并到同一个变更中。
- 不引入新的 build-time codegen 作为 IPC-02 的必需项；当前四个聚合出口 + 运行时遍历已满足“只移动契约定义”的兼容目标。

## 9. 盘点与验证记录

- **静态盘点**（2026-12-18）：374 个方法通道全部映射到唯一注册函数；19 个事件通道全部有主进程发送点；19 个监听器全部有 renderer 显式导出；13 个 host owner（13 个注册函数，133 个通道）与 22 个 module owner（23 个注册函数，241 个通道）；共 35 个 owner、36 个注册函数、374 个通道。
- **守卫测试**：`npx vitest run tests/ipcContract.spec.ts tests/ipcRegistration.spec.ts` 通过，2 个测试文件、13 个用例。
- **变更范围**：IPC-01 未修改 `src/` 下的契约、handler、preload 或 renderer 实现；新增本报告与[通道附录](./ipc-channel-map.md)，并更新执行清单、路线图及 IPC 规则文档中的过时引用。
- **后续**：进入 IPC-02 前，先按第 8 节建立聚合等价性与 renderer/preload 一致性守卫，再开始迁移第一个域。
