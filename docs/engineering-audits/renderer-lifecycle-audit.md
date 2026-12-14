# Renderer 订阅、监听器与定时器生命周期审计（LIFE-01）

- 审计日期：2026-12-22（CST）
- 仓库：`/home/lov3smu/projects/NToolBox`
- 基线：分支 `develop`，`a3eb04f`；工作区已有大量未提交改动（77 项状态条目），本审计未回滚、未覆盖任何既有文件
- 环境：Linux 7.0.0-48-generic x86_64，Node v24.24.0，npm 11.21.3
- 范围：`src/renderer/src` 下 609 个非 `*.spec.ts` 的 `.vue` / `.ts` 文件（含全部 spec 共 713 个）
- 约束遵守：本审计只新增本文件；未修改生产代码、测试、`package.json`、`AGENTS*`、`README*` 或计划文档；未启动 Electron；未触碰 5173 开发实例或数据库容器；未运行 Prettier；未 commit

> 结论先行：常规卸载路径大多成对清理，`Clipboard` 的同步路径、`usePaneResize`、`useConfig` 引用计数、Chat/Redis 的主清理逻辑以及 Terminal 的常规清理路径都是正向样例。但存在 **异步挂载回调在卸载后继续注册监听器/定时器**、**弹层 `await nextTick` 后的监听器竞态**、**拖拽监听器无卸载兜底** 和 **Terminal 异步创建会话未取消** 等确认缺口；详见第 4 节（GAP-01～GAP-06）。现有测试没有 50 次重复 mount/unmount 的压力用例。
>
> 后续：LIFE-02 已修复 GAP-01～GAP-06 并补重复生命周期测试，结果与残留矩阵见 [LIFE-02 整改报告](../engineering-baselines/lifecycle-02-remediation.md)；本文件保留审计时点数据。

## 1. 方法与口径

### 1.1 执行方式

1. 用静态扫描列出所有资源获取点：`onMounted/onUnmounted/onBeforeUnmount/onActivated/onDeactivated`、`onCleanup/onScopeDispose`、preload 暴露的 `on*` 订阅、`addEventListener/removeEventListener`、`setInterval/setTimeout/requestAnimationFrame`、`ResizeObserver/MutationObserver/IntersectionObserver`、`watch/watchEffect`、`<KeepAlive>`、路由与懒加载。
2. 对命中的生产文件逐文件核对注册函数、清理函数、卸载钩子、是否幂等、是否只在 `create/mounted` 注册；对核心页面和共享组件额外按路径人工复核。
3. 对当前测试做“重复挂载/清理断言”检索，并运行与本审计直接相关的现有测试（不启动 Electron、不写入文件）。
4. 对无法用静态证据定级的项，标为“可疑”并给出 LIFE-02 的验证方法，不把运行时推断当作确认事实。

### 1.2 可复现的静态扫描命令

以下命令在本仓库当前快照可直接运行（`rg` 未安装）：

```bash
# 资源/生命周期全量定位（本次输出 652 行；用于定位，不等于资源条数）
grep -REn --include='*.ts' --include='*.vue' \
  "addEventListener|removeEventListener|setInterval|setTimeout|requestAnimationFrame|new (ResizeObserver|MutationObserver|IntersectionObserver)|on(Unmounted|BeforeUnmount|Activated|Deactivated)|KeepAlive|watch(Effect)?\(" \
  src/renderer/src | grep -v '\.spec\.ts'

# 精确统计 preload 订阅调用点（本次为 23；排除 import/export/re-export 行）
grep -REn --include='*.ts' --include='*.vue' \
  "\b(onChatStreamChunk|onChatStreamEnd|onChatApprovalRequest|onChatApprovalResolved|onChatSessionsCleared|onTerminalData|onTerminalExit|onRedisMessage|onRedisStateChanged|onClipboardChanged|onNotificationCreated|onUpdateState|onConfigChanged|onNavigateTo|onSettingsTab|onSettingsCloseRequested|onShowAbout|onWindowMaximized|onWindowFullscreen)(\?\.)?[[:space:]]*\(" \
  src/renderer/src | grep -v '\.spec\.ts' | wc -l
```

统计口径：

- 计数对象是 `src/renderer/src` 下非 `*.spec.ts` 的 `.vue` / `.ts` 文件（包含 3 个 `mock.ts` 与类型声明文件；本次这些文件未检出目标注册模式）。一处调用一行计一次，同一行多次出现按出现次数计（例如 `AppDateTimePicker` 的一次 `nextTick` 回调内三行注册计 3 处）。
- “preload 订阅调用点”不含 `src/renderer/src/ipc/index.ts` 的导出栏；`IPC_LISTENERS` 共 19 个名称，详见附录 A。
- “清理点”优先记录调用卸载钩子/释放函数的行；返回取消函数但仅在异步回调内调用的，单独标注竞态。
- 行号基于当前工作区快照，工作区存在未提交改动，后续变动会使行号偏移。

### 1.3 已运行的现有测试

命令（只读运行，未修改文件）：

```bash
npx vitest run \
  tests/ipcBridge.spec.ts \
  tests/settingsClose.spec.ts \
  src/renderer/src/views/settings/state/lifecycle.spec.ts \
  src/renderer/src/composables/chatSendFlow.spec.ts \
  src/renderer/src/composables/useAutoSaveConfig.spec.ts \
  tests/settingsExternalConfig.spec.ts \
  src/renderer/src/components/electron/NotificationCenter/NotificationCenter.spec.ts \
  src/renderer/src/components/base/AppColorPicker/AppColorPicker.spec.ts \
  src/renderer/src/components/business/ImagePreviewDialog/ImagePreviewDialog.spec.ts
```

结果：**9 个测试文件、42 个用例全部通过**。其中 `NotificationCenter.spec.ts` 有 1 个与本审计无关的 `clamp-viewport` 指令未注册警告（不影响通过）。

这批测试能证明：preload 监听器返回可调用的 `removeListener`、设置窗口关闭/配置监听器在单次卸载时被移除、Chat 发送流程在测试收尾时卸载宿主。它们**不能**证明重复挂载 50 次后回到基线，见第 6 节。

## 2. 清单摘要

### 2.1 总量

| 类别 | 数量 | 说明 |
| --- | ---: | --- |
| 生产 `.vue` / `.ts` 文件 | 609 | 不含 104 个 `*.spec.ts` |
| `onMounted` | 81 | |
| `onUnmounted` | 48 | |
| `onBeforeUnmount` | 35 | |
| `onActivated` / `onDeactivated` | 2 / 1 | Chat、Terminal |
| `onCleanup` / `onScopeDispose` | 0 / 0 | 未使用组合式清理 API |
| preload 订阅名 / 调用点 | 19 / 23 | 23 个调用点中 22 个有卸载清理，1 个无清理 |
| `addEventListener` 调用点 / 文件 | 118 / 60 | `removeEventListener` 125 处（含重复防护/多条清理路径） |
| `setInterval` | 7 | 7 个都有 `clearInterval` |
| `setTimeout` | 48 | 其中 2 处是 `await new Promise(resolve => setTimeout(...))` |
| `requestAnimationFrame` | 9 | 2 处有取消，其余一次性/带状态守卫 |
| Observer 构造点 | 9（8 个文件） | 全部有 `disconnect()` 调用（见附录 C.4） |
| `watch` | 177 | 生产代码未发现 `watchEffect`、顶层模块级 watcher |
| 路由 | 35 个工具路由 + 2 个宿主路由 | 视图全部通过 `loadView` 动态导入 |

### 2.2 DOM 监听器分布

按注册目标（只统计简单 `target.addEventListener(...)` 形式的 118 处）：

| 目标 | 数量 |
| --- | ---: |
| `window` | 73 |
| `document` | 36 |
| `MediaQueryList`（`narrowQuery`、`splitMedia`、`theme` 的 `mediaQuery` 等） | 6 |
| 具体元素（SQL 编辑器按钮 2、终端容器 1） | 3 |

事件类型前几位：`keydown` 36、`pointerdown` 14、`resize` 11、`click` 9、`scroll` 7、`change` 6、`pointermove`/`pointerup`/`mousemove`/`mouseup`/`mousedown` 各 4、`visibilitychange` 2、`ntb-theme-changed` 3。

118 处中，**3 处没有对应的 `removeEventListener`**：

- `utils/theme.ts:264`（系统主题 `matchMedia`，App 级单例，见 5.2）
- `views/database/components/SqlEditor/useSqlExecution.ts:40-41`（CodeMirror 动态创建的 gutter 按钮，节点销毁时随之释放）
- `views/terminal/useTerminal.ts:186`（终端容器 `contextmenu`，容器随 runtime 销毁）

另外 57 个文件中的每一处 `addEventListener` 都能在本文件找到对应移除（`useTerminal` 的 resize 监听有移除，但它的行内 contextmenu 监听是上述 3 处例外之一）；但“存在移除行”不等于“所有卸载路径都执行了移除”，因此需要结合第 4 节的异步竞态和拖拽生命周期单独判断。

### 2.3 路由与 KeepAlive

- `src/renderer/src/router/routes.ts:10` 用 `import.meta.glob('../views/*/module.ts', { eager: true })` 只 eager 导入轻量 sidecar，实际视图通过 `loadView` 动态导入；`routes.ts:23-44` 为 35 个工具路由，`hostRoutes` 再追加 2 个宿主路由。未发现 eager 导入重页面。
- `src/renderer/src/App.vue:7-9`：主路由唯一的 `<KeepAlive :include="['Chat', 'Terminal']">`，组件名由 `views/chat/index.vue:1296`、`views/terminal/index.vue:168` 的 `defineOptions` 对齐；无 `max`，但 include 只有两个名字，缓存上界受控。
- `App.vue:104`：`standalone = computed(() => route.path === SETTINGS_PATH)`；`App.vue:2` 为 `<AppShell v-if="!standalone">`。因此在主窗口导航到 `/settings` 时，不只显示设置页，而是**销毁 `AppShell` 及其内部 KeepAlive 缓存**（Chat/Terminal 会被真正卸载，而不是仅失活）。设置通常由独立设置窗口打开（`src/main/windows/index.ts:399` 加载 `/settings`），但主窗口搜索设置成果走 `actions/searchActions.ts:398,409` 的 `router.push('/settings?...')`，这条路径会触发上述卸载。
- Chat/Terminal 的常规跨工具切换是 KeepAlive 失活/激活；`useChatView.ts:362-381` 有 `onActivated/onDeactivated/onUnmounted`，Terminal 有 `onActivated` 与 `onBeforeUnmount`。失活时 Chat 会解绑 document 监听，但 setup 作用域里的 watcher 和 IPC 订阅仍然存活（见 5.1）。
- 分屏 `SplitPane.vue:27-46` 通过 `defineAsyncComponent` 按 path 动态解析页面并用组件级 `Map` 缓存；分屏二级页不在 KeepAlive 中，切换分屏工具会真实 mount/unmount。这是除路由切换外另一条高频重复挂载路径。

### 2.4 核心页面与共享组件覆盖结论

| 范围 | 主要资源 | 结论 |
| --- | --- | --- |
| `App.vue` | `onNavigateTo/onConfigChanged/onShowAbout`、window keydown、route watcher | 监听器在 `onUnmounted` 移除（`App.vue:193-196`）；监听注册早于 `await`，无异步竞态。KeepAlive 被设置路由销毁是结构风险，见 5.2 |
| `AppShell/AppTitleBar/WindowControls/NotificationCenter/UpdateDialog` | `useConfig`、`onConfigChanged/onWindowFullscreen/onWindowMaximized/onNotificationCreated`、matchMedia、router.afterEach、document 点击/键盘、keydown | 均有成对移除；`WindowControls` 与 `NotificationCenter` 均为 mounted 注册/卸载移除。见附录 A/B |
| 文件浏览 `FileExplorer` | document click/keydown、`searchTimer`、`ResizeObserver` | 完整清理：`useFileExplorer.ts:50-52`、`useExplorerListing.ts:338-339`、`useExplorerVirtual.ts:185-188` |
| Chat | 监听器在 setup 注册、stream 监听按 run 注册、`onMounted` 异步加载、KeepAlive、document 监听、`setInterval`/`setTimeout`/`rAF`、多个 watcher | 常规路径清理较完整（`useChatSessions.ts:120,832-835`、`useChatStream.ts:425-441,1005-1021`、`useChatView.ts:377-382`）；存在 **GAP-02 异步挂载竞态**、**GAP-05 定时器**与 KeepAlive watcher 可疑项 |
| Terminal | setup 注册 IPC 监听、`MutationObserver`、每 runtime `ResizeObserver`、`onMounted` 异步创建 tab/PTY | 常规卸载清理完整（`useTerminal.ts:386-400`）；存在 **GAP-01 异步创建/关闭竞态** |
| Redis | `onRedisMessage/onRedisStateChanged`、`pubsub`、1s TTL ticker、click/keydown 菜单、query watcher | 监听器和定时器都在卸载清理（`useRedisPage.ts:89-92`、`useRedisBrowser.ts:114-122`、`useRedisSidebar.ts:46,135-138`）；主进程连接常驻是既有语义，见 5.4 |
| Database | window/document 点击/键盘、拖拽 resize、visibilitychange、polling interval、防抖保存 timer、`ResizeObserver` | 大部分正确清理；**GAP-04 拖拽监听缺卸载兜底**、**GAP-05 防抖 timer 未消除** |
| Settings | `onSettingsTab/onConfigChanged/onSettingsCloseRequested`、tab 搜索 timer、自动保存 timer、`usePaneResize` | 有完整 dispose 链（`state/lifecycle.ts:60-66`、`state/navigationState.ts:104-105`、`state/autosaveState.ts:715-737`）；现有测试覆盖单次卸载 |
| Clipboard | `onClipboardChanged`、30s interval、`navigator` 操作 | 常规卸载干净、可作正向样例；**GAP-02 异步 onMounted 竞态**使其不是 100% 安全 |
| Notifications | `onNotificationCreated`、document pointerdown/keydown | 成对清理（`NotificationCenter.vue:160-164`） |
| Updates | 更新中心 Store 的 `onUpdateState`、更新弹窗 keydown | 弹窗 keydown 清理；**GAP-06 Store 订阅无取消** |
| 共享基础控件 | `AppAutocomplete/AppColorPicker/AppDateTimePicker/AppSelect`、弹层/菜单的 window 监听 | 大多数成对；**GAP-03 三处 `nextTick` 后注册竞态** |

## 3. 按类别观察

### 3.1 preload 订阅（onXxx -> 返回取消函数）

`src/renderer/src/ipc/index.ts:25-31` 的 `createSubscriber` 直接把回调交给 `window.electronAPI[name]`，preload（`src/preload/index.ts:24-28`）对每次调用执行一次 `ipcRenderer.on` 并返回 `removeListener` 包装。**没有去重层**：同一组件重复注册就会产生多个真实回调。因此生命周期审计的核心是每次调用都必须被保存并调用返回函数。

- 19 个 listener 名称全部被使用；23 个调用点中 22 个在卸载或单次运行收尾时调用取消函数。
- 仅 `stores/updates.ts:56` 的 `onUpdateState(applyState)` 没有保存返回值，也没有释放路径。
- 多处 `onConfigChanged`（5 处）是不同 owner 的独立订阅，每个都清理；`stores/config.ts` 用 `subscribers` 引用计数避免重复订阅。
- `useChatStream` 的 4 个 stream 监听器按 run 粒度挂载，`cleanupRun` 负责释放；重复 run 有 requestId 过滤与运行表去重，清理是幂等的。
- 附录 A 给出 23 个调用点及清理位置。

### 3.2 DOM listener

- 绝大部分是“打开浮层/菜单时注册、关闭或卸载时移除”的模式，集中在 `components/base` 与 `components/business`；共享控件的 `onBeforeUnmount(closePanel/close)` 清理多数可靠。
- 3 处无显式移除：主题单例 1 处、代码编辑器动态按钮 2 处、终端容器 1 处（元素随 DOM/runtime 释放，不属于进程级累积）。
- **不能仅凭“文件内存在 removeEventListener”判定安全**：`AppAutocomplete/AppColorPicker/AppDateTimePicker` 的注册在 `await nextTick()` 之后，卸载时 close 已经执行，随后仍会注册；`useChatContextPanel/useLayout/useTableColumns/useQueryTabActions/useResultGridColumns` 的拖拽监听只有指针 up 时才移除，没有 unmount 兜底。

### 3.3 定时器与 rAF

- 7 个 interval 全部配对清理，包括 Database 两个按需 autoglobal polling（只在对话框开启时启动，关闭/卸载停止）和 Clipboard 30s 时钟。
- 48 个 timeout 中，出现 5 处“无卸载清理”的直接 setTimeout 调用：`SearchModal/useSearchQuery.ts:128,156`、`views/chat/composables/useChatRail.ts:49`、`views/database/useSidebar.ts:397`、`views/database/useTabs/tabPersistence.ts:152`。其余有卸载清除、通过 flush 清除、或是一次性的对象 URL 回收/页面 reload。
- `useAutoSaveConfig.ts:48` 自身没有卸载钩子，但 Settings 的 `lifecycle.ts:65` 在卸载时调用 flush，flush 在 `useAutoSaveConfig.ts:64` 清除 pending timer；因此当前产品路径正确，但依赖调用方记得 flush（见 5.2）。
- 9 处 rAF 中，`useChatMessageList.ts:65` 未保存/取消 frame；`clampViewport.ts:44,49` 与 `theme.ts:188` 也没有取消，但回调内有 `isConnected`/一次性数据属性守卫。Dashboard 与 AppSelect 有显式取消。
- Redis 的 1s TTL clock 在页面打开期间持续运行，即使无 TTL 字段/未连接也不停（`useRedisBrowser.ts:114-117`）；这是唯一明显的常驻空转候选，不是泄漏。

### 3.4 Observer

9 个构造点分布在 8 个文件：`AppInput`、`TabBar`、`useExplorerVirtual`、`ImagePreviewDialog`、`chat/index.vue`（分支弹层）、`ImageThumb`、`image-viewer`、`useTerminal`（per-runtime + theme observer）。全部存在 `disconnect()` 路径；其中 `ImageThumb` 的 IntersectionObserver 在命中后也会主动 disconnect。没有发现只 `observe` 不清理的 observer。

### 3.5 Vue watcher

177 处 `watch` 全部位于组件 `setup` 或 composable/工厂函数内，随 Vue 组件/effect scope 自动停止；未发现生产模块顶层的 `watch`，也没有 `watchEffect`、`onScopeDispose`、`onCleanup`。需要关注的是 **KeepAlive 失活不会停止 setup 作用域内 watcher** 的语义面（Chat 的 route watcher）以及 watcher 回调中创建外部 listener/timer 的情况（已在前述缺口覆盖，如 `useChatWorkspace` 的 keydown）。

### 3.6 Pinia Store

| Store | 资源 | 生命周期结论 |
| --- | --- | --- |
| `stores/config.ts` | 每个引用持有者通过 `useConfig` 的 `onMounted/onUnmounted` 调用 `retain/release`；释放到 0 时移除 `onConfigChanged` | 正向样例；计数有上限保护、引用释放归零时清理 |
| `stores/updates.ts` | 模块级 `subscribed` 布尔，首次 `ensureSubscribed()` 注册 `onUpdateState`，永不取消 | 确认缺口 GAP-06；守卫能防同一模块实例重复订阅，但不能在 store 销毁/HMR/测试重建时解除旧回调 |
| `stores/toast.ts` | 模块级 `toastQueue` + `toastTimer`；`hideToast/clearToastTimer` 清理当前 timer | 视为 App 级单例；无 store dispose，队列和 pending timer 不随组件生命周期处理，生产风险低 |
| `stores/app.ts` | localStorage 读写 | 无监听器/定时器 |

### 3.7 路由守卫与全局事件

- `router/guards.ts:6,12` 的 `beforeEach/afterEach` 在启动时注册一次，无卸载释放（单页应用生命周期内正确）。
- `composables/useSendTo.ts:9` 的 `router.afterEach` 在模块加载时注册且没有返回取消保存；路由单例场景可接受，但不具备测试重复导入时的幂等性。
- `AppTitleBar.vue:162` 每次组件挂载调用 `router.afterEach` 并把返回的移除函数保存到 `removeHistoryListener`，`onBeforeUnmount` 调用它（`AppTitleBar.vue:214`），属于正确清理。
- `utils/globalErrors.ts:94-103` 的 `installGlobalErrorHandlers` 返回 disposer；`main.ts` 没有保存/discard 返回值（App 级一次安装，按设计可接受）。
- `utils/theme.ts:32,264` 的 `mediaQuery` 在 `initTheme()` 中用 `systemListenerAttached` 防重复注册，但无移除入口；仅 main 启动调用一次。`utils/background.ts` 持有全局 object URL，属于 App 级图片资源而非事件监听。
- 组件间主题事件 `ntb-theme-changed`：`theme.ts:148` 派发，`MarkdownEditor.vue:332-336`、`SqlEditor/useSqlEditor.ts:202-206`、`html-viewer/index.vue:328-338` 订阅并卸载移除，均正确。

## 4. 确认缺口

以下条目都能在代码中定位到明确的注册路径与缺失/不可达的释放路径；“风险”按当前产品调用方式估计，未做 Electron 运行时实测。

### GAP-01（高）Terminal 异步创建/关闭会话竞态，可能遗留主进程 PTY 会话

- Owner：`views/terminal/useTerminal.ts`（Terminal 页面与分屏 Terminal）。
- 创建路径：`onMounted`（`useTerminal.ts:367-376`）先 `await Promise.all([getConfig(), terminalListShells()])`，然后 `await createTab()`；`createTab`（`:253-271`）在下一个 tick 后调用 `spawnSession`；`spawnSession`（`:215-252`）调用 `terminalCreate`（`:222`），返回后才写入 `meta.sessionId`。
- 清理路径：`closeTab`（`:282-299`）只有 `meta.sessionId` 已存在时才调用 `terminalKill`（`:286`）；`onBeforeUnmount`（`:386-400`）遍历 `runtimes` 并对已有 `sessionId` 调用 `terminalKill`（`:393`）。
- 问题：  
  1. `onMounted` 在配置/终端列表 IPC 尚未返回时组件卸载，`onBeforeUnmount` 看到空的 `runtimes`，随后 `onMounted` 继续执行 `createTab` 并调用 `terminalCreate`，产生无 owner 的后端会话。  
  2. 标签处于 `connecting` 时用户点击关闭，`closeTab` 因 `meta.sessionId` 尚未回填而跳过 `terminalKill`；`terminalCreate` 随后成功，`spawnSession` 仍把新的 sessionId 赋给已从 `tabs` 移除的 `meta`，main 侧终端会话持续存在。  
  3. `spawnSession` 没有取消 token、request 代次检查或组件公开的 `dispose` 状态。
- 幂等/防重：无。重复快速创建/关闭会累积异步创建。
- 证据级别：**确认缺口**（代码路径和清理条件可直接验证）。
- 建议（LIFE-02）：为 spawn 引入 generation/disposed 标记和启动后检查（若组件已卸载或 tab 已关闭，立即 `terminalKill`）；或把 `terminalCreate` 返回的 promise 纳入关闭/卸载可取消生命周期。压力用例至少覆盖“mount 后立即 unmount（IPC pending）”和“connecting 时 closeTab”。

### GAP-02（高）多个 `onMounted(async)` 在 await 后继续注册订阅/定时器，卸载后无 owner

三条都是同一模式：`onMounted(async () => { await ...; register(); })`，`onUnmounted` 清理变量在竞态时仍为 null；Vue 不会取消 `onMounted` 返回的 promise 后续代码。

1. **Chat（`useChatView`）**
   - 注册点：`onMounted` 在 `useChatView.ts:336`；`await sessionsApi.loadSessions()`（`:338`）、`await sessionsApi.recoverStreamState()`（`:341`）之后，`bindDocumentListeners()`（`:348`）注册 3 个 document 监听（`click/keydown/visibilitychange`，`:296-298`），并在 workspace 对话框打开时注册 window keydown（`:299`）。
   - 清理点：`onDeactivated`/`onUnmounted` 调用 `unbindDocumentListeners()`（`:374`、`:381`）。
   - 竞态：如果 Chat 在 `loadSessions/recoverStreamState` 尚未 resolve 时被卸载（主窗口去 `/settings` 或分屏切换），卸载清理先执行且看到 `documentListenersBound === false`；随后挂起的异步回调继续执行 `bindDocumentListeners()`，监听器永久留下。若只是 KeepAlive 失活，同样会出现“失活页面重新绑定全局 document 监听”的状态；后续 `onActivated` 因守卫为 true 不会重复绑定，但第一次绑定发生在错误时机。
   - 附带：`streamApi.resumePendingStream()`（`:354`）在卸载后仍可能继续，若存在 pending stream 可继续 `beginRun` 并挂载 stream 监听。
   - 证据级别：**确认缺口**。正常路径已正确处理（见 5.1 正向样例），但异步竞态是真实代码路径。
2. **Clipboard（`useClipboardHistory`）**
   - 注册点：`onMounted`（`useClipboardHistory.ts:143`）中先 `await initSnippets()`（`:145`）与 `await clipboardHistory()`（`:146`），之后才 `onClipboardChanged(applyState)`（`:150`）并启动 30s `setInterval`（`:151`）。
   - 清理点：`onUnmounted`（`:156-159`）调用 `removeClipboardListener?.()`、`clearInterval(clockTimer)`。
   - 竞态：加载期间卸载时清理均为空，随后监听器 + interval 被安装且不再释放；重复进入可能累积订阅。
   - 注：同步完成后的常规卸载是 clean 的，仍可作为 LIFE-02 的修复后正向样例；需要在样例前补上竞态修复。
   - 证据级别：**确认缺口**。
3. **Dashboard（`useDashboardData`）**
   - 注册点：`onMounted`（`useDashboardData.ts:26`）在 `await Promise.all([getPackageInfo, getConfig, skillsList])`（`:29`）之后调用 `onConfigChanged`（`:45`）。
   - 清理点：`onUnmounted`（`:53-55`）调用 `removeConfigListener?.()`。
   - 竞态：快速离开 Dashboard 时，`removeConfigListener` 仍为空，Promise 完成后注册的配置监听不会释放；每次快速往返可能累积一个监听。
   - 证据级别：**确认缺口**。

共同修复方向（LIFE-02）：引入 `disposed`/`mountedToken` 标志，所有 `await` 之后先检查；或把注册动作放进“挂载时启动、卸载时取消”的可取消函数。测试使用延迟 resolve 的 IPC promise，验证卸载后 resolve 不再新增监听/定时器。

### GAP-03（中）基础弹层在 `await nextTick` 后无条件注册 window 监听，卸载/关闭竞态会遗留

影响 3 个全局共享控件，任何一个页面使用都可能触发：

| 组件 | 注册 | 现有清理 | 问题 |
| --- | --- | --- | --- |
| `components/base/AppAutocomplete/AppAutocomplete.vue` | `openPanel` 异步函数 `:107`，`await nextTick()` `:112`，`:115-117` 注册 pointerdown/scroll/resize | `closePanel` `:120-126`；`onBeforeUnmount` `:179-181` 调 `closePanel` | `await` 后没有 `if (!open.value) return`；卸载时 `closePanel` 已把 `open` 置 false 且监听器尚未注册，回调恢复后仍注册 3 个 window 监听，之后再无清理 |
| `components/base/AppColorPicker/AppColorPicker.vue` | `openPanel` `:266`，`await nextTick()` `:271`，`:274-276` 注册 | `closePanel` `:283-290`；`onBeforeUnmount(closePanel)` `:331` | 同上；快速关/卸载后再恢复注册，监听残留 |
| `components/base/AppDateTimePicker/AppDateTimePicker.vue` | `openPanel` `:260`，`nextTick` 回调 `:264-269` 中 `:266-268` 注册 pointerdown/resize/keydown | `close` `:273-277`；`onBeforeUnmount` `:441-444` 移除 | 回调没有检查 `open` 或组件已卸载；在 tick 前关闭/卸载后回调仍注册 3 个监听 |

对照正例：`AppSelect.vue:240-272` 在 `await nextTick()` 之后有 `if (!open.value) return`，`onBeforeUnmount(closePanel)` 会把 `open` 置 false，因此竞态被守住；`SettingModelPicker.vue:140-153` 同样在两次 `await nextTick()` 后检查 `open.value`。建议 LIFE-02 在统一弹层基础设施上收敛该模式，而不是逐控件补断言。

- 幂等/防重：无（多个 `openPanel` 并发/重开可并存不同回调）。
- 证据级别：**确认缺口**（组件卸载或关闭早于下一个 tick 时必然多出 3 个 window 监听）。
- 测试：mount 组件 → 触发打开 → 立刻 unmount → flush `nextTick` → 断言 window 上 `pointerdown/scroll/resize`（或 `keydown`）的 add/remove 抵消。

### GAP-04（中）拖拽类全局监听只有 pointerup/mouseup 收尾，没有卸载兜底

| Owner | 注册点 | 释放点 | 卸载处理 | 备注 |
| --- | --- | --- | --- | --- |
| `views/chat/composables/useChatContextPanel.ts` | document `mousemove`/`mouseup` `:135-136` | 仅在 `handleEnd` `:131-132` | 无 | 拖拽中 Chat 卸载/去 `/settings`/切换分屏时残留，直到下次 mouseup |
| `views/database/useLayout.ts` | document `mousemove`/`mouseup` `:23-24`、`:49-50` | `stopSidebarResize`/`stopInfoPanelResize` `:41-42`、`:67-68` | 无 | 数据库页卸载时若正在拖侧栏/info 面板，监听残留 |
| `views/database/table/useTableColumns.ts` | window `mousemove`/`mouseup` `:96-97` | `onUp` `:92-93` | 无 | 鼠标版无 `pointercancel`；拖到窗口外松手可能不触发 mouseup |
| `views/database/query/useQueryTabActions.ts` | window `pointermove`/`pointerup`/`pointercancel` `:185-187` | `onUp` `:178-180` | 无 | 拖拽中关闭/卸载该 query tab 或页面会残留 |
| `views/database/query/useResultGridColumns.ts` | window `pointermove`/`pointerup`/`pointercancel` `:111-113` | `onUp` `:105-107` | 无 | 同上 |

- 风险：监听器持有组件闭包，卸载后仍响应移动事件并修改已不可见的 UI 状态；若 pointerup/mouseup 因窗口失焦、拖出窗口等情况丢失，将长期存在。Mouse 版本（`useTableColumns`、`useLayout`、`useChatContextPanel`）尤其缺少 `pointercancel` 类兜底。
- 幂等/防重：不是幂等的——每次 start 创建新闭包；没有“先停止上次 drag”的统一入口（`usePaneResize` 有 `stop()` 先移除，属于正向样例）。
- 证据级别：**确认缺口（条件触发：拖拽进行中卸载/丢失结束事件）**。
- 建议：每个 composable 在 `onUnmounted` 调用现有 stop 函数；`start*` 开头先 stop 上一次拖拽；mouse 事件可统一为 pointer events 或补 `blur`/`visibilitychange` 兜底。

### GAP-05（低）卸载时未清除的防抖定时器（以及 1 处 rAF）

| Owner | 定时器创建 | 当前清理 | 风险 |
| --- | --- | --- | --- |
| `components/business/SearchModal/useSearchQuery.ts` | `messageSearchTimer` `:128`、`outputSearchTimer` `:156`；由搜索输入触发 | 只在 `resetMessageSearch`/`resetOutputSearch`（`:113-122`、`:143-151`）和下次输入时清除；SearchModal 无 `onUnmounted/onBeforeUnmount` | 输入后 250ms 内导航（例如搜索设置并跳 `/settings`，SearchModal 因 `App.vue:28` 的 `v-if="!standalone"` 卸载）会在卸载后触发 IPC 搜索并写组件 ref |
| `views/chat/composables/useChatRail.ts` | `searchTimer` `:49`（搜索会话片段） | watch 下次触发时 `clearTimeout`（`:44`），无卸载清理 | Chat 被真正卸载（`/settings`）时，最多 250ms 后仍发 `chatSearchMessages` 并修改已卸载状态 |
| `views/database/useSidebar.ts` | `workspaceSaveTimer` `:397`（防抖 400ms） | 只有下次 schedule 时 clear；`useDatabase.ts:121-126` 的 onUnmounted 调 `saveSidebarWorkspace()` 但不清 timer | 卸载后 timer 再触发一次 localStorage 保存；不是进程级资源，但 `getTimerCount()` 不能回基线 |
| `views/database/useTabs/tabPersistence.ts` | `saveTimer` `:152`（防抖 400ms） | 只有下次 schedule 时 clear；卸载时 `useDatabase` 调 `saveTabs()` 不清理 | 同上 |
| `views/chat/composables/useChatMessageList.ts` | `scrollFrame = requestAnimationFrame` `:65` | 回调内自设 `scrollFrame=0`；无 `cancelAnimationFrame` on unmount | 一次性 rAF，回调有 `messagesContainer` 判空；风险低，但严格计数下卸载后仍可能有 1 个 frame 待执行 |

- 幂等/防重：`SearchModal/useSearchQuery`、`ChatRail` 在重入输入时会先 clear 旧 timer，但都不清理组件卸载后的 pending timer；database 两处 timer 在卸载后还会再次触发一次写入，属于有意的 flush 语义但未显式“消抖/取消防抖”。
- 证据级别：**确认缺口（低危：一次性、有界；无长期持有）**。
- 建议：把 timer 与 owner 的生命周期绑定（卸载清 timer）；对于“unmount 时仍要落盘”的需求，先显式 flush 再 clearTimeout，而不是让防抖 timer 在卸载后补执行。

### GAP-06（低）更新中心 Store 的 `onUpdateState` 订阅没有取消

- 位置：`src/renderer/src/stores/updates.ts:18` 模块级 `subscribed`、`:53-56` `ensureSubscribed()` 注册 `onUpdateState(applyState)`，`initialize()`（`:107-109`）与 `openUpdateCenter()`（`:86`）调用。
- 清理点：**未发现清理**；返回值未保存，无 `$dispose`/`onScopeDispose` 钩子，模块级 `subscribed` 也不复位。
- 幂等/防重：同一模块实例内由 `subscribed` 防重复订阅；若 `pinia` /store 实例被销毁重建或 HMR 重新执行模块，旧回调仍挂在 preload 的 IPC emitter 上并引用旧 store 状态，无法解除。
- 风险：生产单页生命周期内通常只创建一次，实际增长风险低；测试、热更新、未来嵌入式多 Pinia/多实例场景会累积。
- 证据级别：**确认缺口（无释放路径），生产影响低**。
- 建议：保存 `removeUpdateStateListener`，在 store dispose 或模块提供 reset/dispose 时调用；保留一次性守卫，但注意在释放后允许重新订阅。

## 5. 可疑项、边界与正向样例

### 5.1 Chat KeepAlive 的 watcher/订阅边界

- `useChatView.ts:357-360` 在 setup 中直接 `watch` 全局 `route.query` 的 `tab/session/prompt/search`，回调 `consumeRouteState()` 不检查当前 `route.path === '/chat'`。KeepAlive 失活不会停止 setup watcher，因此当 Chat 被缓存而路由切到另一个带同名 query key 的页面时，Chat 仍可能消费这些参数并 `router.replace` 当前路由的 query。当前主窗口最接近的路径是 `/settings?tab=...`（但该路径会销毁 AppShell/缓存，见 5.2）；其他页面对 `tab/session/prompt/search` 的使用较少，因此标为**可疑**，需用 KeepAlive+路由测试确认时序。建议加 `route.path === '/chat'` 与激活态守卫。
- Chat 失活时 `onChatSessionsCleared` 监听、`useConfig` retain、各种 setup watcher 仍存活；`onChatSessionsCleared` 更新缓存状态可能是期望行为（后台会话清除后缓存保持一致），但需要与“失活页面不应响应全局事件”的产品预期确认。`chatVisible` 只在 `onActivated/onDeactivated` 间同步，用于未读计数，不代表停止监听。
- `useChatView.ts:291-309` 的 `bindDocumentListeners/unbindDocumentListeners` 使用 `documentListenersBound` 幂等守卫，激活时重新绑定、失活时解绑，是 KeepAlive 场景的正向设计（但受 GAP-02 异步挂载竞态影响）。
- `useChatWorkspace.ts:467-469` 在 `workspaceDialogOpen` 变化时加/移除 window keydown，但自身无卸载清理；当前由 `useChatView.ts:299,308` 在 bind/unbind 中一并移除同一个 `onWorkspaceDialogKey`。这是强耦合的清理方式：若以后拆出/复用 `useChatWorkspace`，会留下监听。标为**可疑（依赖父级）**。

### 5.2 设置路由与 KeepAlive 缓存销毁

- `App.vue:2,7-10,104` 的结构意味着主窗口访问 `/settings` 会卸载整棵 `AppShell`，包括 `KeepAlive` 内的 Chat/Terminal；这不是 KeepAlive 失活，而是**缓存销毁**。主窗口搜索设置成果确实会 `router.push('/settings?...')`（`actions/searchActions.ts:398,409`，`SearchModal/useSearchResults.ts:63` 传入 `router.push`）。
- 该事实对 LIFE-02 很重要：重复挂载压力测试必须覆盖“`/chat` → `/settings` → `/chat`”（真正 unmount/remount），不能只测普通路由切换（仅 deactivate），否则无法暴露 GAP-01/GAP-02/GAP-03。同时若产品希望设置页不销毁 KeepAlive 缓存，应作为单独设计问题评估，不应只在测试里绕过。
- `SearchModal` 在 `App.vue:28` 使用 `v-if="!standalone"`，进入 `/settings` 会被卸载，GAP-05 中的搜索 timer 因此有现实触发路径。

### 5.3 清理链依赖调用方/父级的地方

- `composables/useAutoSaveConfig.ts` 自身没有 `onUnmounted`/`dispose()` 返回，依赖 Settings 的 `createSettingsLifecycle` 在卸载时 `flush`（`state/lifecycle.ts:60-66`）来清除 timer 和等待在途写；仅在当前唯一消费者（`state/autosaveState.ts:486`）正确。标为**可疑（可复用性）**：如果未来在其他页面使用，忘记 flush 就会留下 pending timer / 在卸载后继续写。
- `useChatWorkspace` 的 window keydown（见 5.1）。
- `useChatSession` 的 `narrowContextQuery` 监听与 onChatSessionsCleared 都在 composable 内部挂载/卸载，当前无需父级处理。
- `useConfig` 的引用计数依赖每个调用方都在 setup 顶层调用（`onMounted/onUnmounted`）；如果在条件分支或非组件上下文调用，retain/release 会失衡。当前 13 个调用点均在 setup 顶层。

### 5.4 按设计保留、不应误判为泄漏

- Redis 主进程会话“常驻”：`useRedisConnections.ts:23` 注释明确“主进程会话常驻”，`useRedisPage` 卸载不调用 `redisCloseAll`；`useRedisPage.ts:89-92` 只退订两个 renderer IPC 监听和 pubsub。不能按“页面卸载后连接还在”判泄漏，但应在产品文档中明确连接关闭由用户操作/退出应用触发。
- `useRedisBrowser.ts:114-117` 的 1s TTL ref 时钟即使未连接也在 tick；`useClipboardHistory.ts:151` 30s 时钟同理。两者都在卸载 clear；属于可接受的低开销时钟，列为**空转观察项**。
- `useTerminal.ts:186` 的 contextmenu 与 `useSqlExecution.ts:40-41` 的按钮监听绑定在临时 DOM 节点上，节点销毁即释放，不需要单独 remove；但若未来这些节点被长期复用，应补移除。
- `utils/theme.ts` 的 `mediaQuery`、`router/guards.ts` 的守卫、`useSendTo.ts` 的 `router.afterEach`、`stores/toast.ts` 的 timer 都是 App/模块级单例。它们在单次页面生命周期内不增长；本次不把它们当作泄漏，但记录为无 dispose 的单例（对 HMR、多实例/测试隔离是潜在风险）。
- `main.ts:24` 直接 `useConfigStore(pinia).loadConfig()` 不经过 `retain/release`，这是初始加载而非订阅；不会挂 `onConfigChanged`。

### 5.5 正向样例

- **Clipboard 常规路径**（同步完成后的卸载）：`useClipboardHistory.ts:156-159` 调用取消函数并 `clearInterval`；若先在 GAP-02 修复异步挂载竞态，可作为压力测试的正向基线。
- **Chat document listener 幂等守卫**：`useChatView.ts:293-309`，激活/失活重复调用不会重复注册；配合 `onActivated/onDeactivated` 正确。
- **Chat stream 按 run 清理**：`useChatStream.ts:516-571` 将 4 个 listener 放入 `run.cleanup`，`cleanupRun`（`:425-441`）统一释放，`onUnmounted`（`:1005-1021`）再次兜底；requestId 过滤和 `runs` 去重防止旧回调生效。
- **Settings 生命周期**：`state/lifecycle.ts:60-66` 卸载时依次 dispose 配置监听、关闭监听、导航监听并 flush；`tests/settingsClose.spec.ts:112`、`tests/settingsExternalConfig.spec.ts:494` 已断言单次卸载移除。
- **Config Store 引用计数**：`stores/config.ts:27-38` 在订阅者归零时移除；`useConfig.ts:9-10` 与组件 mounted/unmounted 对称。
- **usePaneResize**：`:126` `onUnmounted(stop)`；`:66-72` start 前先 stop，避免拖拽监听重复。
- **Redis**：`useRedisPage.ts:89-92` 卸载调用两个 off + `pubsub.unsubscribeAll()`；`useRedisBrowser.ts:119-122`、`useRedisSidebar.ts:46,135-138` 清理 ticker/监听；`useRedisSidebar` timer 在 `onUnmounted` 清理。
- **preload 桥接**：`tests/ipcBridge.spec.ts:54-67` 对 19 个 listener 都断言返回 unsubscribe 且调用后 `removeListener` 生效。
- **指令型清理**：`utils/clampViewport.ts:50-54` 的 `unmounted` 移除 resize/timer；`utils/modalShell.ts:113-119` 的 directive `beforeUnmount` 释放全局栈与监听。

## 6. 重复挂载测试缺口与 LIFE-02 建议

### 6.1 现有测试覆盖

- 本次检索没有发现任何 50 次（或其它循环次数）重复 mount/unmount 压力用例，也没有在卸载后断言 DOM listener/active timer 回到基线的测试。`grep` 命中的 `.unmount()` 主要用于测试收尾，不是压力断言：
  - `src/renderer/src/views/settings/state/lifecycle.spec.ts`：单次挂载后断言卸载顺序（`disposes navigation before flushing...`），带 mocks。
  - `tests/settingsClose.spec.ts:112`、`tests/settingsExternalConfig.spec.ts:494`：各一条“removes ... listener on unmount”单次断言。
  - `tests/ipcBridge.spec.ts:54-67`：对每个 preload listener 做一次订阅/取消，能证明桥接语义，不能证明组件生命周期。
  - `src/renderer/src/composables/chatSendFlow.spec.ts`：用 `createRenderer` 挂载宿主、`afterEach` 卸载；验证 chat 流程而非 50 次泄漏。
  - 29 个 spec 中存在 `wrapper.unmount()`，但均用于清理，未对 listener/timer 活跃数断言。
- Fake timer 只在 `syncState.spec.ts`、`actionsState.spec.ts`、`useAutoDirName.spec.ts`、`chatSendFlow.spec.ts`、`useToast.spec.ts`、`useAutoSaveConfig.spec.ts` 出现，且 `vi.getTimerCount()` 只用于设置同步/动作的局部时序，不属于生命周期基线断言。
- 因此 LIFE-02 必须新增“挂载 N 次后的活跃资源计数”基础设施，而不能仅复用现有测试。

### 6.2 建议的 LIFE-02 测试矩阵

建议在 `tests/rendererLifecycleStress.spec.ts`（jsdom）中集中实现，并辅以 co-located composable spec；共享 helper 放 `tests/helpers/lifecycleTracker.ts`。核心 helper 用 `vi.spyOn(window/document, 'addEventListener'/'removeEventListener')` 记录 active listener 集合（按 target + event + capture + handler 标识去重），用 `vi.useFakeTimers()` + `vi.getTimerCount()` 检查 timer，并对 IPC mock 的 `on*` 返回 unsubscribe  spies 统计 `subscribed - unsubscribed`。每轮结束后 assert 回到挂载前基线；再循环 50 次。

| 目标 | 注入/场景 | 必须断言 |
| --- | --- | --- |
| `AppShell` + `AppTitleBar` + `WindowControls` + `NotificationCenter` | mock `@/ipc` 的订阅 API、`matchMedia`，循环 50 次 mount/unmount | `onConfigChanged/onWindowFullscreen/onWindowMaximized/onNotificationCreated` 的注册数 = 取消数；window/document listener 计数回基线；router.afterEach 钩子数量不增长 |
| Chat（`views/chat` 或 `useChatView` harness） | 延迟 resolve `chatSessionMetas`/`getConfig`，在 pending 期间 unmount；另做 KeepAlive deactivate→activate 50 次 | document `click/keydown/visibilitychange` listener 不增长；`onChatSessionsCleared`、4 个 chat stream listener 取消数 = 注册数；`ChatRail` search timer、rAF 不残留；GAP-02 用例在修复前必须稳定失败 |
| Terminal（`useTerminal` / Terminal 页面） | 延迟 resolve `terminalCreate`；mount 后立即 unmount；`connecting` 时 `closeTab`；循环 50 次 | 不产生无 owner 的 `terminalCreate` 结果；每个创建成功的 session 都有 `terminalKill`；`onTerminalData/onTerminalExit`、resize、theme MutationObserver、runtime ResizeObserver 均回到基线 |
| Clipboard（`useClipboardHistory`） | 延迟 resolve `clipboardHistory()`，在 pending 期间卸载；随后 50 次正常 mount/unmount | pending 状态下 `onClipboardChanged` 不注册、interval 不启动（修复后）；正常 50 次循环后 listener 与 interval 计数回基线（作为正向样例） |
| Dashboard（`useDashboardData`） | 延迟 resolve `getPackageInfo/getConfig/skillsList`，期间卸载 | 卸载后不再订阅 `onConfigChanged`；50 次循环订阅/取消平衡 |
| `AppAutocomplete/AppColorPicker/AppDateTimePicker` | 触发打开后立刻 unmount 并 flush `nextTick`；另做快速开关 | window `pointerdown/scroll/resize/keydown` 活跃数无增量；不残留 3 个监听（GAP-03） |
| Database 拖拽与防抖 | `useLayout`/`useTableColumns`/`useQueryTabActions`/`useResultGridColumns` 启动拖拽后卸载；`useSidebar/tabPersistence` 改动后立即卸载 | pointer/mouse listener 回基线；拖拽结束回调不再修改状态；`vi.getTimerCount()` 回基线（GAP-04/05） |
| ChatRail / SearchModal 防抖 | 输入后 100ms 内卸载（SearchModal 通过 `v-if` 卸载模拟；Chat 通过真正卸载模拟） | 卸载后 `getTimerCount()` 不增加，不触发 IPC 搜索（GAP-05） |
| Updates Store | 新 Pinia 实例 `initialize()` 后 `$dispose`，再重复若干次或重置模块；也可直接断言 API 返回的 unsubscribe 可调用 | 订阅数有界/可释放（GAP-06）；至少记录当前失败事实，防止被当作“已清理” |
| FileExplorer / Redis | 50 次正常 mount/unmount（Redis mock pubsub 和两条 IPC 订阅） | FileExplorer click/keydown、search timer、ResizeObserver；Redis offState/offMessage、unsubscribeAll、TTL interval、sidebar click/keydown/timer 均回基线 |
| Settings | 扩展现有 `lifecycle.spec.ts`/`settingsClose.spec.ts` 为循环 50 次 | `onConfigChanged/onSettingsCloseRequested/onSettingsTab` 取消数匹配；auto-save timer 在卸载后不残留 |

### 6.3 可直接落地的测试/修复切入点

- 在 `tests/rendererLifecycleStress.spec.ts` 中先写 GAP-01/02/03 的失败用例（红），再在 LIFE-02 修复；这样修复有可验证证据，符合“有证据的修复”验收口径。
- 复用现有测试基础设施：Chat 的 node renderer 见 `src/renderer/src/composables/chatSendFlow.spec.ts`；Settings 的 IPC mock 与 wrapper 生命周期见 `tests/settingsClose.spec.ts` 和 `tests/settingsExternalConfig.spec.ts`；jsdom 环境用 `// @vitest-environment jsdom`。
- 如果新增测试文件/用例，按 `tests/AGENTS.md` 的文档计数约定，LIFE-02 需要同步 `npm run check:docs -- --update`（本审计不改动这些计数）。
- 验收口径对应执行计划：目标页面反复挂载/卸载 50 次后，**window/document listener、IPC listener、interval/timeout/rAF、observer 四类计数全部回到基线**。对本环境至少应能在 `vi.getTimerCount()` 与自建 listener tracker 上得到可复现的前后差值。

## 附录 A：preload 订阅调用清单（23 个调用点，19 个 listener）

清理列中 `无` 表示代码中未发现保存/调用返回值。`useChatStream` 的清理路径是 per-run `cleanupRun`（`:425-441`）和卸载兜底（`:1005`）。

| Listener | 注册点 | 清理点 | 判定 |
| --- | --- | --- | --- |
| `onChatStreamChunk` | `composables/useChatStream.ts:522` | `useChatStream.ts:425-441`（run cleanup）、`:1005`（unmount） | 已正确清理（按 run） |
| `onChatStreamEnd` | `composables/useChatStream.ts:569` | 同上 | 已正确清理 |
| `onChatApprovalRequest` | `composables/useChatStream.ts:530` | 同上 | 已正确清理 |
| `onChatApprovalResolved` | `composables/useChatStream.ts:552` | 同上 | 已正确清理 |
| `onChatSessionsCleared` | `composables/useChatSessions.ts:108` | `useChatSessions.ts:120`（`onUnmounted`） | 已正确清理 |
| `onTerminalData` | `views/terminal/useTerminal.ts:335` | `useTerminal.ts:388` | 已正确清理（异步创建另有 GAP-01） |
| `onTerminalExit` | `views/terminal/useTerminal.ts:347` | `useTerminal.ts:389` | 已正确清理 |
| `onRedisMessage` | `views/redis/useRedisPage.ts:48` | `useRedisPage.ts:91` | 已正确清理 |
| `onRedisStateChanged` | `views/redis/useRedisPage.ts:44` | `useRedisPage.ts:90` | 已正确清理 |
| `onClipboardChanged` | `views/clipboard/useClipboardHistory.ts:150` | `useClipboardHistory.ts:157` | 卸载清理存在，但注册位于异步之后（GAP-02） |
| `onNotificationCreated` | `components/electron/NotificationCenter/NotificationCenter.vue:156` | `NotificationCenter.vue:163` | 已正确清理 |
| `onUpdateState` | `stores/updates.ts:56` | **无** | 确认缺口 GAP-06 |
| `onConfigChanged` | `App.vue:185`；`components/business/AppTitleBar/AppTitleBar.vue:198`；`stores/config.ts:30`；`views/dashboard/useDashboardData.ts:45`；`views/settings/state/autosaveState.ts:713` | `App.vue:195`；`AppTitleBar.vue:212`；`config.ts:37`（release）；`useDashboardData.ts:54`；`autosaveState.ts:717` | 均清理；Dashboard 注册位于异步之后（GAP-02） |
| `onNavigateTo` | `App.vue:173` | `App.vue:194` | 已正确清理 |
| `onSettingsTab` | `views/settings/state/navigationState.ts:86` | `navigationState.ts:105`（`dispose`） | 已正确清理 |
| `onSettingsCloseRequested` | `views/settings/state/autosaveState.ts:733` | `autosaveState.ts:736`（`disposeSettingsCloseListener`） | 已正确清理 |
| `onShowAbout` | `App.vue:186` | `App.vue:196` | 已正确清理 |
| `onWindowMaximized` | `components/electron/WindowControls/WindowControls.vue:91` | `WindowControls.vue:97` | 已正确清理 |
| `onWindowFullscreen` | `components/business/AppTitleBar/AppTitleBar.vue:199` | `AppTitleBar.vue:213` | 已正确清理 |

## 附录 B：含 `addEventListener` 的文件清单（60 文件，118 处）

列说明：`add 行` 为 `addEventListener` 调用行；`remove 行` 为同文件 `removeEventListener` 调用行；`生命钩子` 为 `onUnmounted/onBeforeUnmount` 行；判定按本文件主要监听路径，细节以正文为准。`—` 表示未发现对应行。

| 文件 | add 行 | remove 行 | 生命钩子 | 判定 |
| --- | --- | --- | --- | --- |
| `App.vue` | 189 | 197 | 193 | 已正确清理 |
| `components/base/AppAutocomplete/AppAutocomplete.vue` | 115, 116, 117 | 124, 125, 126 | 179 | 确认缺口 GAP-03（await 后注册） |
| `components/base/AppColorPicker/AppColorPicker.vue` | 215, 216, 274, 275, 276 | 210, 211, 288, 289, 290 | 331 | 确认缺口 GAP-03；拖拽监听由 closePanel 清理 |
| `components/base/AppDateTimePicker/AppDateTimePicker.vue` | 266, 267, 268 | 275, 276, 277, 442, 443, 444 | 441 | 确认缺口 GAP-03（nextTick 回调） |
| `components/base/AppSelect/AppSelect.vue` | 270, 271, 272 | 339, 340, 341 | 423 | 已正确清理（await 后有 open 检查） |
| `components/base/HoverPopover/HoverPopover.vue` | 185, 186, 187 | 189, 190, 191, 209, 210, 211 | 206 | 已正确清理 |
| `components/base/OverflowMenu/OverflowMenu.vue` | 89, 90, 91, 92 | 103, 104, 105, 106 | 124 | 已正确清理 |
| `components/business/AboutDialog/AboutDialog.vue` | 105 | 109 | 109 | 已正确清理 |
| `components/business/AppShell/AppShell.vue` | 156 | 157 | 157 | 已正确清理 |
| `components/business/AppTitleBar/AppTitleBar.vue` | 195, 196, 197 | 209, 210, 211 | 208 | 已正确清理 |
| `components/business/FileExplorer/useFileExplorer.ts` | 46, 47 | 51, 52 | 50 | 已正确清理 |
| `components/business/ImagePreviewDialog/ImagePreviewDialog.vue` | 235 | 237, 252 | 251 | 已正确清理 |
| `components/business/InlineAiDialog/InlineAiDialog.vue` | 198 | 200, 206 | 205 | 已正确清理 |
| `components/business/MarkdownEditor/MarkdownEditor.vue` | 332 | 336 | 335 | 已正确清理 |
| `components/business/OnboardingDialog/OnboardingDialog.vue` | 270 | 271 | 271 | 已正确清理 |
| `components/business/PluginInstallDialog/PluginInstallDialog.vue` | 419 | 420 | 420 | 已正确清理 |
| `components/business/SendToMenu/SendToMenu.vue` | 82, 83 | 85, 86 | 96 | 已正确清理 |
| `components/business/SettingModelPicker/SettingModelPicker.vue` | 152, 153 | 160, 161 | 238 | 已正确清理（await 后有 open 检查） |
| `components/electron/NotificationCenter/NotificationCenter.vue` | 154, 155 | 161, 162 | 160 | 已正确清理 |
| `components/electron/UpdateDialog/useUpdateDialog.ts` | 30 | 31 | 31 | 已正确清理 |
| `components/layout/SplitPicker/SplitPicker.vue` | 148, 149, 150, 151 | 155, 156, 157, 158 | 154 | 已正确清理 |
| `composables/useChatSessions.ts` | 89 | 90 | 90, 120, 832 | 已正确清理 |
| `composables/usePaneResize.ts` | 101, 102, 103 | 96, 97, 98 | 126 | 已正确清理（start 前 stop） |
| `utils/clampViewport.ts` | 46 | 53 | — | 已正确清理（指令 `unmounted`） |
| `utils/globalErrors.ts` | 94, 95 | 100, 101 | — | 可疑（有 disposer，main 未调用；App 级单次） |
| `utils/modalShell.ts` | 110, 111 | 77, 78 | — | 已正确清理（指令 `beforeUnmount`） |
| `utils/theme.ts` | 264 | — | — | 可疑（App 级单例，无卸载入口） |
| `views/chat/composables/useChatContextPanel.ts` | 135, 136 | 131, 132 | — | 确认缺口 GAP-04（拖拽） |
| `views/chat/composables/useChatView.ts` | 296, 297, 298, 299 | 305, 306, 307, 308 | 377 | 确认缺口 GAP-02（异步挂载竞态） |
| `views/chat/composables/useChatWorkspace.ts` | 468 | 469 | — | 可疑（依赖 useChatView 统一解绑） |
| `views/database/components/CreateConnectionDialog.vue` | 71 | 72 | 72 | 已正确清理 |
| `views/database/components/EditConnectionDialog.vue` | 66 | 67 | 67 | 已正确清理 |
| `views/database/components/SqlEditor/useSqlEditor.ts` | 202 | 206 | 205 | 已正确清理 |
| `views/database/components/SqlEditor/useSqlExecution.ts` | 40, 41 | — | — | 已正确清理（按钮节点随编辑器销毁；无显式移除） |
| `views/database/index.vue` | 349, 350 | 354, 355 | 353 | 已正确清理 |
| `views/database/query/useQueryTabActions.ts` | 185, 186, 187 | 178, 179, 180 | — | 确认缺口 GAP-04（拖拽） |
| `views/database/query/useResultCellMenu.ts` | 249, 250 | 254, 255 | 253 | 已正确清理 |
| `views/database/query/useResultGridColumns.ts` | 111, 112, 113 | 105, 106, 107 | — | 确认缺口 GAP-04（拖拽） |
| `views/database/query/useResultHeaderMenu.ts` | 61, 62 | 66, 67 | 65 | 已正确清理 |
| `views/database/table/useTableColumns.ts` | 96, 97 | 92, 93 | — | 确认缺口 GAP-04（拖拽） |
| `views/database/table/useTableRowMenu.ts` | 119, 120 | 124, 125 | 123 | 已正确清理 |
| `views/database/table/useTableToolbar.ts` | 61 | 62 | 62 | 已正确清理 |
| `views/database/useDatabase.ts` | 113, 114, 115 | 122, 123, 124 | 121 | 已正确清理 |
| `views/database/useInstanceStatus.ts` | 191 | 194 | 193 | 已正确清理 |
| `views/database/useLayout.ts` | 23, 24, 49, 50 | 41, 42, 67, 68 | — | 确认缺口 GAP-04（拖拽） |
| `views/html-viewer/index.vue` | 328 | 338 | 336 | 已正确清理 |
| `views/image-hosting/useImageHostUpload.ts` | 274 | 278 | 277 | 已正确清理 |
| `views/image-viewer/index.vue` | 575, 576 | 590, 591 | 589 | 已正确清理 |
| `views/json-parser/useJsonParser.ts` | 524, 525 | 536, 537 | 535 | 已正确清理 |
| `views/markdown/useMarkdownDocument.ts` | 375 | 379 | 378 | 已正确清理 |
| `views/markdown/useMarkdownWorkspace.ts` | 555, 556 | 565, 566 | 564 | 已正确清理（注册早于 await） |
| `views/password-manager/components/PasswordGeneratorDialog/PasswordGeneratorDialog.vue` | 374 | 376, 381 | 381 | 已正确清理 |
| `views/password-manager/useVaultManager.ts` | 699, 705, 706, 707, 708 | 700, 713, 714, 715, 716, 717 | 711 | 已正确清理 |
| `views/redis/useRedisBrowser.ts` | 114 | 120 | 119 | 已正确清理 |
| `views/redis/useRedisSidebar.ts` | 131, 132 | 136, 137 | 46, 135 | 已正确清理 |
| `views/settings/components/ExtensionsManager/useExtensionsManager.ts` | 167, 168 | 176, 177 | 175 | 已正确清理 |
| `views/settings/components/ShortcutRecorderDialog/ShortcutRecorderDialog.vue` | 114 | 118, 123 | 123 | 已正确清理 |
| `views/template-center/components/EmailBodyEditor/EmailBodyEditor.vue` | 422, 423 | 427, 428 | 426 | 已正确清理 |
| `views/terminal/useTerminal.ts` | 186, 368 | 387 | 386 | resize 已正确清理；contextmenu 随元素；异步创建见 GAP-01 |
| `views/wechat-formatter/useWechatFormatter.ts` | 608 | 634 | 633 | 已正确清理 |

## 附录 C：定时器、rAF 与 Observer

### C.1 `setInterval`（7 处，全部清理）

| 位置 | Owner / 用途 | 清理点 | 判定 |
| --- | --- | --- | --- |
| `composables/useChatStream.ts:87` | Chat 运行计时 | `stopClock` `:92-95`，运行表空时停止；`onUnmounted` `:1020` | 已正确清理 |
| `views/chat/components/ChatApprovalCard.vue:165` | 审批倒计时 | `stopTicker` `:154-157`，watch 变化时停止；`onUnmounted` `:172` | 已正确清理 |
| `views/clipboard/useClipboardHistory.ts:151` | Clipboard 相对时间 30s 时钟 | `onUnmounted` `:158` | 同步路径已清理；异步注册见 GAP-02 |
| `views/database/useInstanceStatus.ts:29` | 服务状态自动刷新 | `stopAutoRefresh` `:16-22`；`onUnmounted` `:193-195` | 已正确清理 |
| `views/database/useSessions.ts:49` | 会话列表自动刷新 | `stopAutoRefresh` `:36-41`；`onUnmounted` `:154` | 已正确清理 |
| `views/redis/useRedisBrowser.ts:115` | Redis TTL 1s 时钟 | `onBeforeUnmount` `:119-122` | 已正确清理（常驻空转见 5.4） |
| `views/unix-timestamp/index.vue:379` | 时间戳页面 1s 时钟 | `onUnmounted` `:387-391` | 已正确清理 |

### C.2 `setTimeout`（48 处，按文件聚合；括号内为清理说明）

| 位置 | 清理/判定 |
| --- | --- |
| `api/client.ts:57` | `finally clearTimeout` `:85`；已正确清理 |
| `components/base/CopyButton/CopyButton.vue:54` | `flash` 先清、`onBeforeUnmount` `:71-73` 清；已正确清理 |
| `components/base/HoverPopover/HoverPopover.vue:71,79` | `onBeforeUnmount` `:206-209` 清；已正确清理 |
| `components/business/FileExplorer/useExplorerListing.ts:284` | `onUnmounted` `:338-339` 清；已正确清理 |
| `components/business/InlineAiDialog/InlineAiDialog.vue:177` | `onUnmounted` `:205-207` 清；已正确清理 |
| `components/business/SearchModal/useSearchQuery.ts:128,156` | 无卸载钩子/无卸载清理；**GAP-05** |
| `composables/useAutoDraft.ts:43` | `onUnmounted` `:64-67` 调 `flush`，`flush` `:27-29` 清；已正确清理 |
| `composables/useAutoSaveConfig.ts:48` | 自身无卸载钩子；Settings `state/lifecycle.ts:65` 卸载 flush → `useAutoSaveConfig.ts:64` 清；已正确清理（依赖调用方） |
| `composables/useChatSessions.ts:188,214` | `onUnmounted` `:832-835` 清；已正确清理 |
| `composables/useChatStream.ts:525,1002` | run `cleanupRun` `:427-429`；卸载 `unmount` `:1008-1011`；stopFallback `:184-185`；已正确清理 |
| `stores/toast.ts:37` | `clearToastTimer` `:9-13`、`hideToast`/下一次显示清；无 store dispose；App 级 |
| `utils/clampViewport.ts:45` | 指令 `unmounted` `:50-54` 清 timer；已正确清理 |
| `utils/theme.ts:189` | 无清理；一次性 App 级，未发现卸载需求；可疑（无 dispose） |
| `views/chat/composables/useChatRail.ts:49` | 无卸载清理；**GAP-05** |
| `views/chat/composables/useRunTrace.ts:151` | `onUnmounted` `:156-157` 清；已正确清理 |
| `views/database/components/ConnectionSidebar.vue:150` | `onUnmounted` `:155` 清；已正确清理 |
| `views/database/query/useResultGridState.ts:46` | `onUnmounted` `:516-517` 清；已正确清理 |
| `views/database/useSidebar.ts:397` | 无 clear；**GAP-05** |
| `views/database/useTabs/tabPersistence.ts:152` | 无 clear；**GAP-05** |
| `views/html-viewer/index.vue:146` | `onUnmounted` `:336-337` 清；已正确清理 |
| `views/http-client/httpClientUtils.ts:80` | 一次性 `URL.revokeObjectURL`；无需卸载清理 |
| `views/http-client/useHttpComposer.ts:73` | `onUnmounted` `:221-222` 清；已正确清理 |
| `views/http-client/useHttpHistory.ts:31` | `onUnmounted` `:64-65` 清；已正确清理 |
| `views/http-client/useHttpWorkspace.ts:137` | `onUnmounted` `:352-353` 清；已正确清理 |
| `views/image-hosting/useImageLinkCopy.ts:30` | `onUnmounted` `:60-61` 清；已正确清理 |
| `views/json-parser/useJsonParser.ts:88` | `onUnmounted` `:535-538` 清；已正确清理 |
| `views/markdown/useMarkdownDocument.ts:115,128,140` | `onUnmounted` `:378-383` 清；已正确清理 |
| `views/market/index.vue:650` | `onUnmounted` `:655` 清；已正确清理 |
| `views/redis/useRedisSidebar.ts:42` | `onUnmounted` `:46` 清；已正确清理 |
| `views/settings/index.vue:287,305` | `searchHitTimer` 由 `clearSearchHit` `:258-267`（卸载 `:333`）清；`tabSearchTimer` `:332` 清；已正确清理 |
| `views/settings/state/actionsState.ts:248` | 页面 reload 前刻意延迟；无卸载需求（应用即将重载） |
| `views/settings/state/syncState.ts:245,466,489` | 同上是 reload 前延迟；无卸载需求 |
| `views/template-center/debouncedRef.ts:11` | `onBeforeUnmount` `:17` 清；已正确清理 |
| `views/template-center/useEmailTemplates.ts:139` | `useTemplateCenter.ts:122-123` 卸载调 `flushEmailLocalDraft`，其内 `:118` 先清 timer；已正确清理（经 flush） |
| `views/wechat-formatter/useWechatFormatter.ts:215,228` | `onUnmounted` `:633-636` 清；已正确清理 |
| `views/wechat-formatter/wechatFormatterUtils.ts:69` | 一次性 revoke；无需卸载清理 |

> 另有两处 `await new Promise(resolve => setTimeout(...))`：`views/settings/components/McpServerPanel/McpServerPanel.vue:388`（250ms）与 `views/settings/index.vue:291`（120ms，循环等待设置项定位）。它们是一次性延迟 Promise，`settings/index.vue` 有 `locateToken` 失效守卫；本审计将其归为“可接受的一次性延迟”，未计入强制清理缺口。若用 fake timer 做“卸载后 0 timer”断言，需要单独豁免或改成可取消定时器。

### C.3 `requestAnimationFrame`（9 处 / 6 个文件）

| 位置 | 清理/判定 |
| --- | --- |
| `components/base/AppSelect/AppSelect.vue:327,330` | `stopPositionTracking` `:300-303` 在 closePanel/unmount 取消；已正确清理 |
| `views/dashboard/useDashboardGroups.ts:23` | `onBeforeUnmount` `:40-42` 取消；已正确清理 |
| `utils/clampViewport.ts:44,49` | 无 cancel；回调 `run` 有 `el.isConnected` 守卫且指令 unmounted 清 timer；低风险 |
| `utils/theme.ts:188` | 命中 `requestAnimationFrame(() => requestAnimationFrame(done))` 的嵌套，无 cancel；仅操作 `dataset`，App 级；可疑（无 dispose） |
| `views/chat/composables/useChatMessageList.ts:65` | 无 cancel；回调对 `messagesContainer` 判空；**GAP-05（低）** |
| `views/settings/index.vue:282` | 在 `locateSettingsRow` 内，`locateToken` 与 `hit.row.isConnected` 守卫；无 cancel 但卸载后不修改组件状态；已正确清理（带守卫） |

> 注：`AppSelect.vue:328` 的 `if (typeof requestAnimationFrame !== 'function') return` 只是 polyfill 守卫，不是注册点；`requestAnimationFrame` 实际调用点为 327/330。

### C.4 Observer（9 个构造点，8 个文件，全部有 disconnect）

| 位置 | 清理点 | 判定 |
| --- | --- | --- |
| `components/base/AppInput/AppInput.vue:130`（ResizeObserver） | `onBeforeUnmount` `:136-138` disconnect | 已正确清理 |
| `components/base/TabBar/TabBar.vue:74`（ResizeObserver） | `onBeforeUnmount` `:79-82` disconnect；可见性观察后仍保留 | 已正确清理 |
| `components/business/FileExplorer/useExplorerVirtual.ts:181`（ResizeObserver） | `onBeforeUnmount` `:185-188` disconnect | 已正确清理 |
| `components/business/ImagePreviewDialog/ImagePreviewDialog.vue:218`（ResizeObserver） | 隐藏时 `:238-239`、卸载 `:253` disconnect | 已正确清理（nextTick 中重建见 5.3） |
| `views/chat/index.vue:1580`（ResizeObserver，分支弹层） | `onBeforeUnmount` `:1343-1345`、开关变化 `:1572-1574` disconnect | 已正确清理 |
| `views/image-viewer/components/ImageThumb/ImageThumb.vue:66`（IntersectionObserver） | 命中后 `:69-70`、卸载 `:80-82` disconnect | 已正确清理 |
| `views/image-viewer/index.vue:581`（ResizeObserver） | `onBeforeUnmount` `:592-593` disconnect | 已正确清理 |
| `views/terminal/useTerminal.ts:195`（每 runtime ResizeObserver） | 关闭 tab `:288-290`、卸载 `:394` disconnect | 已正确清理（异步创建见 GAP-01） |
| `views/terminal/useTerminal.ts:355`（MutationObserver，主题） | `onBeforeUnmount` `:390` disconnect | 已正确清理 |

## 附录 D：Vue watcher 全量站点（177 处；按文件聚合）

以下均为 `watch(...)`（未发现 `watchEffect`），位于组件 setup 或 composable/工厂内，随组件或 effect scope 自动停止。这里列出站点便于 LIFE-02 定位“watcher 回调内注册外部监听/定时器”的位置；判定统一为“Vue 作用域自动清理”，但 KeepAlive 失活期间作用域仍活跃（见 5.1）。

```text
App.vue: 124, 133
components/base/AppCheckbox/AppCheckbox.vue: 31
components/base/AppSelect/AppSelect.vue: 185
components/base/HoverPopover/HoverPopover.vue: 183, 195
components/base/MessageDialog/MessageDialog.vue: 83
components/base/ModalLayer/ModalLayer.vue: 32
components/base/TabBar/TabBar.vue: 84, 89
components/business/AppShell/AppShell.vue: 166
components/business/FileExplorer/useExplorerListing.ts: 321, 331
components/business/FileExplorer/useExplorerVirtual.ts: 165, 174
components/business/FileExplorer/useFileExplorer.ts: 27
components/business/ImagePreviewDialog/ImagePreviewDialog.vue: 230, 244
components/business/InlineAiDialog/InlineAiDialog.vue: 193
components/business/MarkdownEditor/MarkdownEditor.vue: 341
components/business/OnboardingDialog/OnboardingDialog.vue: 157
components/business/PluginInstallDialog/PluginInstallDialog.vue: 340, 344
components/business/SearchModal/useKeyboardNavigation.ts: 30
components/business/SearchModal/useSearchModal.ts: 49, 69
components/business/SendToMenu/SendToMenu.vue: 90
components/business/SettingModelPicker/SettingModelPicker.vue: 91
components/business/WorkOverviewDialog/WorkOverviewDialog.vue: 330, 334
components/electron/UpdateDialog/useUpdateDialog.ts: 16
components/electron/UpdateDialog/useUpdateNotes.ts: 59, 106
composables/useAutoDirName.ts: 22
composables/useAutoDraft.ts: 40
composables/useChatSessions.ts: 822, 823, 824
composables/useSendTo.ts: 40, 48, 51
views/activity/index.vue: 207, 208
views/chat/MessageList.vue: 541, 554, 571
views/chat/SessionRail.vue: 278
views/chat/components/ChatApprovalCard.vue: 159
views/chat/components/CostPanel.vue: 240
views/chat/components/MemoryPanel.vue: 238, 246, 250
views/chat/components/TaskPanel.vue: 493
views/chat/components/ToolResultDialog.vue: 80
views/chat/composables/useChatComposer.ts: 371, 383, 387
views/chat/composables/useChatProviders.ts: 231, 237, 241, 252, 261
views/chat/composables/useChatRail.ts: 42, 137, 172, 176, 184
views/chat/composables/useChatView.ts: 81, 85, 357, 384
views/chat/composables/useChatWorkspace.ts: 467, 482
views/chat/composables/useRunTrace.ts: 149, 327
views/chat/index.vue: 1572
views/database/components/CellFilterMenu.vue: 64
views/database/components/ConnectionContextMenu.vue: 336
views/database/components/ConnectionForm.vue: 106
views/database/components/ConnectionSidebar.vue: 144, 219
views/database/components/CreateConnectionDialog.vue: 50
views/database/components/CreateTableDialog.vue: 120
views/database/components/EditConnectionDialog.vue: 45
views/database/components/ExplainDialog.vue: 173
views/database/components/FieldSortMenu.vue: 91
views/database/components/QueryChart/QueryChart.vue: 173, 183
views/database/components/SchemaDiffDialog.vue: 184
views/database/components/SqlEditor/useSqlEditor.ts: 162, 169, 180, 187, 197
views/database/components/SqlEditor/useSqlSchema.ts: 109
views/database/components/StructureDialog.vue: 292
views/database/components/TabContextMenu.vue: 54
views/database/components/TableDesignerDialog.vue: 233
views/database/components/TypedCellInput.vue: 71
views/database/index.vue: 293, 305
views/database/query/useQueryTabActions.ts: 48
views/database/query/useQueryTabResults.ts: 22
views/database/query/useResultGridColumns.ts: 132
views/database/query/useResultGridState.ts: 37, 268
views/database/table/useTableColumns.ts: 13
views/database/table/useTableFilters.ts: 89
views/database/table/useTableGridKeyboard.ts: 49
views/database/useAdvanced.ts: 133
views/database/useDatabase.ts: 67
views/database/useLayout.ts: 73
views/database/useSidebar.ts: 403
views/database/useTabs/tabPersistence.ts: 158, 175, 177
views/http-client/useHttpComposer.ts: 71
views/http-client/useHttpResponse.ts: 177, 182
views/http-client/useHttpWorkspace.ts: 150, 160
views/markdown/useMarkdownDocument.ts: 120, 122, 367
views/markdown/useMarkdownWorkspace.ts: 176
views/market/index.vue: 646
views/password-manager/components/PasswordGeneratorDialog/PasswordGeneratorDialog.vue: 363, 368
views/password-manager/useVaultManager.ts: 368, 698
views/plugin-module/components/PluginModuleUi.vue: 126, 127
views/plugin-module/components/PluginUiNode.vue: 229
views/plugin-module/index.vue: 114
views/profiles/index.vue: 319
views/recipes/index.vue: 392, 397, 399, 437
views/redis/components/CollectionValueEditor.vue: 186
views/redis/components/ConsolePane.vue: 97
views/redis/components/PubsubPane.vue: 152
views/redis/components/RedisContextMenu.vue: 125
views/redis/components/RedisKeyContextMenu.vue: 78
views/redis/components/StringValueEditor.vue: 33
views/redis/index.vue: 65
views/redis/useRedisBrowser.ts: 62
views/redis/useRedisPage.ts: 50, 60, 77
views/redis/useRedisSidebar.ts: 36, 61, 101
views/scheduled-tasks/index.vue: 534
views/settings/components/McpServerPanel/McpServerPanel.vue: 376
views/settings/components/ShortcutRecorderDialog/ShortcutRecorderDialog.vue: 108
views/settings/index.vue: 297, 311
views/settings/panels/GeneralPanel.vue: 656
views/settings/panels/ModulesPanel.vue: 95, 117
views/settings/state/autosaveState.ts: 665, 666
views/settings/state/navigationState.ts: 27, 74
views/sql-generator/index.vue: 389
views/template-center/components/EmailBodyEditor/EmailBodyEditor.vue: 402
views/template-center/debouncedRef.ts: 7
views/template-center/useBuiltinTemplates.ts: 50
views/template-center/useEmailTemplates.ts: 134
views/template-center/useSqlTemplates.ts: 74
views/template-center/useTemplateCenter.ts: 107, 114
views/wechat-formatter/useWechatFormatter.ts: 221, 225, 238
views/yaml-editor/useYamlEditor.ts: 161
```

## 附录 E：本次审计的测试与命令记录

- 静态扫描：上述两条 `grep` 命令可复现（输出 652 行 / 23 个订阅调用点）。
- 人工核对重点文件：`App.vue`、`AppShell`、`AppTitleBar`、`FileExplorer`、`Chat`（`views/chat`、`useChatSessions`、`useChatStream`）、`useTerminal`、Redis 页面/composables、Database 页面/composables、Settings state/lifecycle、Clipboard、NotificationCenter、Update store、共享基础弹层与各拖拽 composable。
- 定向测试运行结果：9 个测试文件、42 个用例通过，命令见 1.3。
- 未执行：Electron 启动、真实 listener heap 计数、真实 PTY 创建/关闭、数据库/Redis 容器操作、全量 `npm run test`（避免无关耗时；LIFE-02 修复后应以全量门禁为准）。
