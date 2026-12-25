# 设置状态根工厂依赖与保存时序图（SET-01）

> 任务：SET-01　｜　日期：2026-12-18　｜　状态：Done（审计，不改运行时代码）　｜　类型：Architecture
>
> 关联：[执行任务清单](../engineering-execution-plan.md)　｜　[工程演进路线图](../engineering-evolution.md)　｜　[设置页约定](../../src/renderer/src/views/settings/AGENTS.md)
>
> 基线：`settingsState.ts` 944 行、7 个 `create*State` 域工厂。本报告中的行数、返回 key 数、依赖扇入均为 2026-12-18 的静态快照。SET-02 开工前应先建立“返回 key/顺序 + 保存行为”的特性测试，再以测试锁定基线；不要把本报告当成会随代码自动更新的契约。
>
> 后续状态（2026-12-18）：SET-02 已按本报告 7.2 的首刀建议抽取设置生命周期/保存协议边界，新增 `src/renderer/src/views/settings/state/lifecycle.ts`（稳定 `flush`/`getKind` 端口、`autoSaveIo`、`onMounted`/`onUnmounted` 与 `loadSettingsConfig` 调用）；`settingsState.ts` 公共返回的 330 个 key 及顺序不变，7 个 kind 的 payload/签名/校验与现有 tab/关闭/卸载冲刷语义未改。新增 5 个 spec / 26 个用例，覆盖根工厂 key/顺序与端口接线、生命周期、深链、自动保存语义及真实根工厂/域状态的集成测试；全量 302 文件 / 2074 用例通过。本报告正文保留 SET-01 时点的基线与“测试未建立”等发现，SET-02 实现与验证见[执行任务清单](../engineering-execution-plan.md)的 SET-02 当前实现记录。macOS 原生关闭、托管配置/导出/服务商卡片保存等待、服务商/模型持久化接缝、`configChanged` 本地监听、`settingsContentRef` 绑定与 `settingsTab` 回写 query 等既有缺口均未在本轮修复。
>
> 后续状态（2026-12-18，SET-03）：经用户确认采用“统一全部写协议”的行为修正。新增 `src/renderer/src/views/settings/state/modelPersistence.ts`，服务商卡片保存/移除、聊天默认模型选择与 model kind 自动保存通过同一串行协议，显式写入前先冲刷当前挂起自动保存；移除聊天模型选择后的 `rememberAutoSaveState('model')` 部分快照覆盖，未落盘 model 字段不再被去重丢弃。330 个返回 key/顺序、卡片显式保存交互与主进程 `saveChain` 合并不变；新增 2 个 spec 文件（11 用例）并扩展集成测试 4 例，全量 304 文件 / 2089 用例通过。macOS 原生关闭、托管配置/导出等待、`configChanged` 本地监听、`settingsContentRef` 绑定与 `settingsTab` 回写 query 等仍未修复；SET-03 实现与验证见[执行任务清单](../engineering-execution-plan.md)的 SET-03 当前实现记录。
>
> 后续状态（2026-12-18，SET-04）：同步/托管配置/配置导入导出的保存时序守卫已补齐；`refreshManagedProfile` 先 `await flush(true)` 再刷新，`exportSettingsConfig` 先 `await flushAutoSave(true)` 再导出。新增 2 个 spec 文件（8 用例），全量 306 文件 / 2097 用例通过；业务 busy 门控、Toast、`reloadConfig` 与 600/800ms 整页重载时序保持。macOS 原生关闭、`configChanged` 本地监听、`settingsContentRef` 绑定与 `settingsTab` 回写 query 仍未修复；SET-04 实现与验证见[执行任务清单](../engineering-execution-plan.md)的 SET-04 当前实现记录。
>
> 后续状态（2026-12-21，SET-05）：经用户确认采用“本地未保存优先”的字段/字段组级合并策略。设置根工厂订阅 `configChanged`，读取最新配置后对 7 个自动保存 kind 做三向合并；仅自动保存字段进入合并，服务商卡片、图床等显式草稿不自动刷新；合并不写回配置，未就绪或 section 不完整的配置跳过。新增 `autoSaveExternalMerge.ts` / `autoSaveExternalEntries.ts`，`useAutoSaveConfig` 暴露基线读写，`lifecycle` 卸载时移除监听并抑制合并期间的聊天模型选择补写。新增 2 个 spec 文件（11 用例）并扩展 `useAutoSaveConfig.spec.ts` 1 例，全量 308 文件 / 2109 用例通过。macOS 原生关闭、`settingsContentRef` 绑定与 `settingsTab` 回写 query 等仍未修复；SET-05 实现与验证见[执行任务清单](../engineering-execution-plan.md)的 SET-05 当前实现记录。
>
> 后续状态（2026-12-22，SET-06）：设置剩余收尾与合并细化完成。`settingsContentRef` 经根工厂返回并由 `index.vue` setup 解构（根工厂返回 key 330→331），`settingsTab` 切页回写 query，`ai.retry` 初始读取兼容公开配置的 `baseDelayMs`；macOS 设置窗口原生关闭通过新增 `settingsCloseRequested` 事件请求渲染层先 flush 自动保存，再经 `windowClose` 关闭（事件/监听器 18→19，方法通道仍 352；非 macOS、应用退出与已显式冲刷路径绕过握手，超时兜底）；SET-05 的合并把 `notifications`、`shortcuts`、`audit.rules`、`editor`、`scenario_models`、`local` 拆到子字段，自动保存构建 payload 前等待在途外部合并。新增 3 个 spec 文件（8 用例）并扩展 3 个既有 spec（5 用例），全量 311 文件 / 2122 用例通过。应用退出/系统强制终止和在途保存的并发写入边界仍待后续；SET-06 实现与验证见[执行任务清单](../engineering-execution-plan.md)的 SET-06 当前实现记录。
>
> 后续状态（2026-12-22，SET-07）：应用退出握手、主进程差量写入保护与数组元素级合并完成。`before-quit` 由 `settingsQuitCoordinator` 等待设置窗口 `requestClose()`（3s 兜底）并在其关闭后恢复 `app.quit()`，清理只执行一次；自动保存调用 `patchConfig(payload, base)`，主进程 `configDelta.ts` 只合并相对渲染层上次保存基线的叶子差量，`useAutoSaveConfig` 通过基线版本防止在途保存覆盖并发合并推进的新基线；`fallbackModels`、工具 allow/block/grant 列表、SQL `databases` 与 `script_types` 按值/`name` 元素合并，保留本地顺序、同元素本地优先、超限或非法标识回退本地整数组。新增 2 个 spec 文件（7 用例）并扩展 6 个既有 spec（10 用例），全量 313 文件 / 2139 用例通过。系统级强制终止/注销关机、显式写入并发与真实多平台退出交互仍待后续；SET-07 实现与验证见[执行任务清单](../engineering-execution-plan.md)的 SET-07 当前实现记录。
>
> 后续状态（2026-12-22，SET-08）：服务商卡片保存/移除、聊天模型选择这类携带宽对象/集合映射的显式写入改为以 last-saved 快照为基线提交差量（模型 provider 基线来自 `modelPersistence.getSavedModelState`，provider 卡片同步 keys/base_urls/models/fallback 与内部 `savedCustomProviders`），避免与外部配置写入互相覆盖；主进程 `patchConfig(partial, base)` 在写队列执行时才基于最新配置计算差量，数组按共享 `configArrayMerge.ts` 规则对 base/local/current 做元素合并（新增 `ai.custom_providers` 按 `id` 且上限 20）。自动保存条目与主进程共用同一标识/上限表；其它窄字段面板、托管配置和导入导出保持既有覆盖语义。扩展 4 个既有 spec（6 用例），与 IPC-PERF-01（1 个新 spec / 5 用例）合并全量 314 文件 / 2150 用例通过。系统级强制终止/注销关机、其它显式写入并发及 main handler 执行后才到达的外部写入竞态仍待后续；SET-08 实现与验证见[执行任务清单](../engineering-execution-plan.md)的 SET-08 当前实现记录。

## 1. 结论摘要

1. **根工厂主要剩下的成本是引用装配、生命周期和晚绑定回调，而不只是行数。** 7 个域工厂合计返回 368 个 key，根工厂解构其中 332 个并最终返回 **330** 个 key（310 个来自域工厂、20 个来自根工厂/共享导入）；`autoSaveState` 接收 **106** 个依赖，`loadSettingsConfig` 解构 **119** 个依赖。当前视图侧静态扫描能看到 328 个返回 key 被 `index.vue` 与 9 个面板解构，`refreshAiBudgetStatus`、`defaultShortcuts` 两个 key 没有被视图解构（但仍被内部逻辑使用，不能据此删除）。
2. **自动保存是按 tab 对应的保存种类（kind）取 payload、再由 Promise chain 串行写入的异步链路。** 默认 400ms 防抖；定时器在文本输入聚焦时到点会放弃本次冲刷且不重新排程；未就绪时不保存。`force` 参数只决定失败时是否 Toast，不会绕过校验，也不会让调用方自动 `await`。切 tab、路由 query 变化和 `settingsTab` 事件调用 `flush(false, 旧 kind)` 后立即切页面，不等待写入；关闭按钮、返回应用、配置导入/同步等则大多显式 `await flush(true)`。卸载时的冲刷是 fire-and-forget 的 `void flush(...)`，macOS 原生标题栏关闭也不会经过应用内的关闭动作。
3. **设置持久化不是单一 owner。** `autoSaveState` 负责 7 个 kind，`providerState` 自己直接 `patchConfig` 做卡片显式保存，`syncState`/`actionsState` 负责托管配置、同步、配置导入等写后刷新，`configLoader` 负责加载后重建全部表单状态。主进程 `patchConfig` 通过 `saveChain` 串行化局部写入并基于最新配置合并，避免无关字段互相覆盖；但服务商卡片保存/移除不经过自动保存队列，也不刷新自动保存的 JSON 去重快照，只有聊天默认模型的专门路径显式调用了 `rememberAutoSaveState('model')`。
4. **`configChanged` 的主进程广播由设置页的全局消费者接住，`settingsState` 本地表单不订阅。** 设置窗口的 `App.vue`、使用 `useConfig()` 的 General/Modules/Storage 面板，以及主窗口的标题栏/dashboard 等会重新读取配置；设置根工厂的本地 refs 只在加载、服务商卡片保存后的 `reloadConfig()`、以及托管配置/同步/导入后的整页刷新中更新。设置窗口打开期间由其他窗口或主进程写入的配置，不会被本地表单自动合并，存在后续自动保存用过时本地值覆盖外部改动的风险。
5. **深链由多条路径拼接，当前没有自动化守卫。** 新设置窗口通过 URL hash 的 `?tab=` 初始化，初始 tab 在 `loadSettingsConfig` 内、`getConfig` 之前通过 `initTabFromQuery` 解析；`route.query.tab` 监听、`settingsTab` 事件和 `selectTab`/前进后退分别处理后续切换，旧别名由 `resolveTabId` 解析。`settingsTab` 事件改变 activeTab 时不回写 URL query，整页刷新后可能回到旧 tab。现有 e2e/staging 只做路由文案级冒烟，不能覆盖这些时序。
6. **当前测试基线不足以保护 SET-02。** 设置目录下只有 4 个组件/面板 spec（4 个用例）通过；没有 `createSettingsState`、`useAutoSaveConfig`、自动保存、深链解析、服务商卡片显式保存、托管配置或 `configChanged` 契约的自动化测试，也没有返回 key/顺序守卫。SET-01 未修改运行时源码或测试。SET-02 应先补特性测试；首个高收益边界建议选“设置生命周期/保存协议编排”，服务商/模型持久化接缝作为其后的高优先候选，详见第 7 节。

## 2. 审计范围与口径

### 2.1 审计文件

| 文件                                                                                             | 行数 | 角色                                                                              |
| ------------------------------------------------------------------------------------------------ | ---: | --------------------------------------------------------------------------------- |
| [settingsState.ts](../../src/renderer/src/views/settings/settingsState.ts)                       |  944 | 根工厂：创建域、装配依赖、注册生命周期、返回 330 个 key                           |
| [state/autosaveState.ts](../../src/renderer/src/views/settings/state/autosaveState.ts)           |  644 | 7 个保存 kind 的 payload/校验/签名、watcher、seed/ready；创建 `useAutoSaveConfig` |
| [state/providerState.ts](../../src/renderer/src/views/settings/state/providerState.ts)           |  994 | 服务商卡片、模型目录、显式保存/移除/还原；直接写配置                              |
| [state/configLoader.ts](../../src/renderer/src/views/settings/state/configLoader.ts)             |  396 | 一次性加载配置并回填所有表单；调用 seed/mark ready                                |
| [state/syncState.ts](../../src/renderer/src/views/settings/state/syncState.ts)                   |  533 | 托管配置与跨设备同步；写后刷新、整页重载                                          |
| [state/preferencesState.ts](../../src/renderer/src/views/settings/state/preferencesState.ts)     |  463 | 大部分表单 refs、选项和快捷键编辑状态；不直接写配置                               |
| [state/actionsState.ts](../../src/renderer/src/views/settings/state/actionsState.ts)             |  284 | 窗口控制、返回应用、配置导入导出、网络测试                                        |
| [state/navigationState.ts](../../src/renderer/src/views/settings/state/navigationState.ts)       |  126 | activeTab、tab 历史、查询参数深链、`settingsTab` 监听、切 tab 冲刷                |
| [state/appearanceState.ts](../../src/renderer/src/views/settings/state/appearanceState.ts)       |  125 | 外观表单与即时主题/背景应用                                                       |
| [state/providerModelFetch.ts](../../src/renderer/src/views/settings/state/providerModelFetch.ts) |  152 | 服务商模型测试/远端模型拉取的局部状态与调用                                       |
| [useAutoSaveConfig.ts](../../src/renderer/src/composables/useAutoSaveConfig.ts)                  |  103 | 防抖、串行、去重、强制/静默反馈、`onFocusOut`                                     |
| [index.vue](../../src/renderer/src/views/settings/index.vue)                                     |  336 | 设置页壳、面板持久挂载、SETTINGS_CONTEXT 提供、搜索定位                           |

### 2.2 统计口径

- **返回 key**：调用 `createSettingsState()` 后得到的对象自有属性名；统计保持当前源码顺序但不影响运行时。
- **deps 数**：域工厂入参对象字面量的属性数量，或根工厂通过 `{ ...state }` 展开/显式传入的属性；函数内部对 `deps` 的解构数单独标注。
- **视图消费**：静态扫描 `index.vue` 的 `state` 解构、以及当前 `views/settings/**/*.vue` 中对 `inject(SETTINGS_CONTEXT)` 的解构；不计入运行时动态访问、测试文件或未来新增消费者。
- **根工厂/共享导入**：根工厂内直接定义的函数/ref、根计算的派生值，以及 `settingsOptions`/共享导航等导入项；不属于域工厂返回值。
- 本报告是静态审计快照，没有新增运行时埋点，也没有执行真实 UI 的关闭/保存实验。现有测试基线和本轮执行的命令见第 5、8 节。

## 3. 根工厂依赖图

### 3.1 创建顺序与隐藏回边

| 顺序 | 域工厂                   | 创建时 deps | 返回 key 数 | 主要职责与写入/生命周期关系                                                                                                                   |
| ---: | ------------------------ | ----------: | ----------: | --------------------------------------------------------------------------------------------------------------------------------------------- |
|    1 | `createSyncState`        |           3 |          37 | 托管配置、同步预览/确认、同步状态；调用 `reloadConfig` 和延时 `window.location.reload`；在创建时只收到一个晚绑定 `flush` 回调                 |
|    2 | `createAppearanceState`  |           1 |          20 | 外观/主题/背景 refs 与部分即时应用动作；持久化仍通过 `general` kind 完成                                                                      |
|    3 | `createProviderState`    |           2 |          93 | 服务商/模型目录、卡片显式保存/移除/还原、专用模型选择；直接 `patchConfig`/`reloadConfig`，不依赖 `autoSaveState` 实例                         |
|    4 | `createNavigationState`  |           4 |          17 | activeTab、tab 历史、查询参数解析、`settingsTab` 监听、切 tab 冲刷、`settingsContentRef`；创建时 `flush`/`getKind` 指向尚未创建的自动保存状态 |
|    5 | `createPreferencesState` |           1 |         155 | 通用/外观/快捷键/网络/数据库/AI 等大量表单 refs 与选项；不直接写配置                                                                          |
|    6 | `createActionsState`     |          15 |          25 | 最小化/最大化/关闭/返回应用、配置导入导出、网络测试；创建时收到指向自动保存的晚绑定 `flush`                                                   |
|    7 | `createAutoSaveState`    |         106 |          21 | 7 个 kind 的 payload、校验、签名、watcher、seed/ready 握手（`ready` 由加载结束触发）；对外提供 `flushAutoSave`/`onSettingsFocusOut` 等        |

根工厂中的关键创建时序（以当前源码为准）：

```text
setup
  createSyncState
  createAppearanceState
  createProviderState
  createNavigationState
  createPreferencesState
  register onMounted / onUnmounted
  create autoSaveIo
  createActionsState
  createAutoSaveState
  return 330-key object
```

`onMounted` 闭包在 `autoSaveIo` 和 `autoSaveState` 声明之前注册，`syncState`、`navigationState`、`actionsState` 的 `flush` 参数也在 `flushAutoSave` 声明之前写下。它们当前能工作，是因为这些回调只在 setup 完成后的生命周期/用户事件中执行；但这也意味着依赖方向靠调用时机而非声明顺序保证。`onMounted` 中的 `loadSettingsConfig` 还接收一个包含三个整域对象展开和若干晚绑定回调和自动保存函数的对象。

结构上最明显的一条回边是：`autoSaveState` 需要 `navigationState.activeTab` 才能把 tab 映射成保存 kind，而 `navigationState` 又需要 `autoSaveState.flushAutoSave`/`autoSaveKind` 才能在切 tab 前冲刷；另外 `syncState`、`actionsState` 也需要这条晚绑定 `flush`。这三处闭包是当前根编排的核心循环依赖。

```text
核心回环（创建时以晚绑定闭包引用，运行时才调用）
  navigationState.activeTab ──> autoSaveState.autoSaveKind
  navigationState.flush ───────> autoSaveState.flushAutoSave
  syncState.flush ─────────────> autoSaveState.flushAutoSave
  actionsState.flushAutoSave ──> autoSaveState.flushAutoSave

其他扇入
  preferencesState / appearanceState / providerState ──refs、helpers──> autoSaveState
  preferences/appearance/provider 三个状态对象 + 显式回调 ──> loadSettingsConfig
  autoSaveState.seed/mark ──> loadSettingsConfig 的加载收尾
```

### 3.2 根返回对象与消费者

按返回 key 的声明来源分组：

| 来源             | 返回 key 数 |
| ---------------- | ----------: |
| preferencesState |         149 |
| providerState    |          66 |
| syncState        |          35 |
| actionsState     |          25 |
| appearanceState  |          20 |
| navigationState  |          12 |
| autoSaveState    |           3 |
| 根工厂/共享导入  |          20 |
| **合计**         |     **330** |

根工厂/共享导入的 20 个 key 为：`DEFAULT_SHORTCUT_ACTIONS`、`applyAiPreset`、`configImportConfirm`、`configTransferBusy`、`databaseEditorOptions`、`databaseEditorThemes`、`fontSizeOptions`、`fontFamilyOptions`、`contentWidthOptions`、`backgroundSizeOptions`、`backgroundOpacityRange`、`backgroundBlurRange`、`isMac`、`menuItems`、`shortcutActionItems`、`shortcutTools`、`swatchStyle`、`themeOptions`、`themeStyleOptions`、`year`。其中真正由根工厂承担的逻辑是 `applyAiPreset`、快捷键派生项/编辑辅助、配置导入导出确认状态和生命周期钩子。

当前视图侧静态扫描（`index.vue` 与 General/Appearance/Models/Assistant/Database/SqlGenerator/Network/Shortcuts/About 共 10 个消费文件）看到 **328/330** 个返回 key 被解构，未出现在视图解构中的是 `refreshAiBudgetStatus` 和 `defaultShortcuts`；两者仍分别被 `configLoader`/`preferencesState` 使用，是当前公共返回面的存量部分。消费 SETTINGS_CONTEXT 的 9 个面板都用 `inject(SETTINGS_CONTEXT) as any` 取得扁平对象，没有针对这 330 个 key 的类型或顺序守卫。SET-02 必须保留这些 key 与现有顺序，不能用“没有视图消费”作为删除依据。

### 3.3 域依赖扇入

`autoSaveState` 的 106 个入参按根工厂中的来源拆分：

| 依赖来源         |    数量 | 典型内容                                                             |
| ---------------- | ------: | -------------------------------------------------------------------- |
| preferencesState |      82 | 通用、外观之外的偏好、数据库、AI 行为、网络、快捷键、SQL 配置等 refs |
| appearanceState  |       9 | theme、themeStyle、font、background 等                               |
| providerState    |      12 | `aiProvider`、`aiProviderModel`、模型目录/来源与克隆归一化 helpers   |
| navigationState  |       1 | `activeTab`                                                          |
| 根工厂           |       2 | `showError`、`io`                                                    |
| **合计**         | **106** |                                                                      |

`loadSettingsConfig` 的函数体解构 **119** 个依赖；它的调用对象在根工厂 `onMounted` 中由 `...preferencesState`（155 个 key）、`...appearanceState`（20 个 key）、`...providerState`（93 个 key）三个整对象展开，再叠加 11 个显式项（`initTabFromQuery`、`showError`、`loadManagedProfileInfo`、`loadSyncInfo`、`refreshAiBudgetStatus`、`syncBackgroundImage`、`initModelConfigs`、`seedAutoSaveStates`、`markAutoSaveReady`、`autoSaveIo`、`AUTO_SAVE_KINDS`）组成。当前三个域对象的返回 key 两两无重名；`initModelConfigs` 既在 `providerState` 展开中出现又被显式重复传入（同一绑定，当前无害），也说明依赖面靠对象展开而非类型约束隐式拼接。

这意味着任何新增字段通常同时牵动根工厂的解构/返回、某个域工厂的入参、自动保存 signature/payload、校验函数和加载回填。依赖扇入是根工厂“耦合感”的主因，不必只以行数判断拆分收益。

### 3.4 根工厂自己还保留什么

- 7 个域工厂的创建、依赖装配与解构；`onMounted`/`onUnmounted` 注册与 `loadSettingsConfig` 调用。
- 晚绑定的 `flush`/`getKind` 回调和 `autoSaveIo` 共享对象。
- `applyAiPreset`：直接写多个 preferencesState 的 AI 行为 refs，并设置 `appliedPresetId`。
- `shortcutTools`/`shortcutActionItems`：由共享快捷键默认值、工具注册表和 `formatAccelerator` 派生。
- 配置导入导出的 `configTransferBusy`/`configImportConfirm` 局部 refs（由 actionsState 的导入导出操作使用）。
- 模板/页面需要的选项、`isMac`、`year` 等共享导入或轻量派生值。

## 4. 保存与生命周期时序

### 4.1 加载、seed 与 ready

```text
setup
  创建 7 个域；navigationState 注册 settingsTab 监听
  root 注册 onMounted / onUnmounted
  autoSaveState 建立 signature / aiProviderModel watcher（ready=false）

mounted（settingsState）
  platform = navigator.platform.toLowerCase()
  await loadSettingsConfig(...)
    editorPresets = f(platform)
    initTabFromQuery()                  // 初始 ?tab= 深链
    config = await getConfig()
    if 必需配置段缺失: showError; return // 不再 seed/mark ready
    void loadManagedProfileInfo(); void loadSyncInfo()
    回填各域 refs、主题、语言、背景等；触发 provider/模型初始化
    providers = await getAiProviders(); initModelConfigs(providers)
    pkg = await getPackageInfo()
    autoSaveIo.lastAutoStart = autoStart
    seedSavedStates(AUTO_SAVE_KINDS)
    markAutoSaveReady()

unmounted（settingsState）
  disposeNavigation()
  void flushAutoSave(false, autoSaveKind())
```

- 初始 tab 的读取发生在配置真正加载之前；`ready` 要等整个顺序完成后才成立。按当前 `schedule()`/`flush()` 的 ready 门控设计，加载期间的回填不会触发写入，加载结束时的 seed 会把当前各 kind 的 payload 当作“已保存状态”；测试仍应确认挂载过程中不会因异步 watcher 调度产生额外的初始保存（尤其是 `aiProviderModel` 的独立 watcher）。
- 设置页不提供统一的 loading 空白屏；面板会先以默认值渲染，用户若在 `ready` 前修改字段，加载回填可能覆盖这些修改，且 `ready` 成立后不会自动补救。当前代码没有把这段窗口显式挡在 UI 外。
- 配置段缺失时 `loadSettingsConfig` 提前返回，`markAutoSaveReady()` 不会执行，页面仍可能显示默认表单；在页面重载或重新挂载之前，自动保存不会启用。这是配置损坏路径下的可恢复性缺口，非正常配置的常见路径。

### 4.2 7 个自动保存 kind、payload 与触发

| kind        | 对应 tab            | payload 顶层                                                                    | 保存前校验               | 保存成功副作用（`onSaved`）                                       |
| ----------- | ------------------- | ------------------------------------------------------------------------------- | ------------------------ | ----------------------------------------------------------------- |
| `general`   | general、appearance | app、update、appearance、notifications、clipboard_history                       | 无分组校验               | 若 auto_start 变化则调用 `setAutoStart` 并更新 `io.lastAutoStart` |
| `model`     | api                 | ai.provider、ai.timeout、ai.retry、ai.monthly_budget、ai.fallback               | `getModelGroupError`     | 无                                                                |
| `assistant` | assistant           | ai.persona、temperature、usage、context、attachments、agent、local、tool_result | `getAssistantGroupError` | 无                                                                |
| `database`  | database-client     | database 下各字段                                                               | 无分组校验               | 无                                                                |
| `sql`       | sql-generator       | sql_generator 下各字段、databases、scriptTypes                                  | `getSqlGroupError`       | 无                                                                |
| `network`   | network             | network.proxy、market_sources                                                   | `getNetworkGroupError`   | 无                                                                |
| `shortcuts` | shortcuts           | app.shortcuts                                                                   | 无分组校验               | `reloadMenu`                                                      |

`image-hosting`、`extensions`、`modules`、`storage`、`about` 五个 tab 没有自动保存 kind（`autoSaveKind()` 返回空）；这些面板的保存由各自组件/专用 IPC 处理，本报告的自动保存链路不覆盖它们。

自动保存的公共语义（[useAutoSaveConfig.ts](../../src/renderer/src/composables/useAutoSaveConfig.ts)）：

- `watch(autoSaveSignature)` 在签名变化时调用 `schedule()`；当前签名数组有 **93** 个元素，覆盖 7 个 kind 用到的可见 refs，但不包含 `activeTab`，也不包含 `aiProviderModel`/provider 卡片草稿字段。
- `schedule()` 只在 `ready` 且当前 tab 有 kind 时设置 400ms 定时器。定时器触发时若焦点仍在可编辑文本控件（`input`（非 button/checkbox 等）、`textarea`、`contenteditable`）中，则**直接返回且不重新排程**；之后要等失焦冲刷或新的签名变化才会再次尝试。
- `.settings-content` 上的 `focusout` 调用 `onSettingsFocusOut`。若事件目标在 `.provider-card` 内则跳过；否则以 `force=true` 调用默认 `flush()`，即不防抖、会显示错误 Toast。
- `flush(force = false, kind = getKind())`：清掉当前定时器；未 ready 或没有 kind 时直接返回 resolved；否则把任务排到内部 Promise chain 末尾。任务执行时构建 payload、按 kind 的 `JSON.stringify` 结果与上次成功保存快照对比、去重、调用该 kind 的校验、调用 `patchConfig`，成功后才更新快照并执行 `onSaved`。
- 因为 payload 在链内任务执行时构建，后续排队的 flush 可以读到更新后的 refs；链保证 auto-save 自己的写入顺序，但不会自动等待其他模块的直接 `patchConfig` 调用。
- `force` 只控制校验失败和保存失败时是否 Toast；它不跳过校验、不只是否防抖的另一套路径，也不会让调用方等待。Tab 切换传入 `force=false`，因此切换时校验失败可能是静默的。
- `autoSaveState` 另设 `watch(aiProviderModel, () => void persistChatModelSelection())`：它不是由 tab kind 或 400ms 防抖触发的普通 payload；ready 后把聊天默认模型的选择通过同一个 auto-save chain 的 `enqueueAutoSave` 直接写入 `{ ai: { provider, models } }`，成功后调用 `rememberAutoSaveState('model')`。`aiProviderModel` 变化在加载期也可能发生，但 `persistChatModelSelection` 会先检查 ready。
- `getSqlGroupError` 在准备保存时会重置/设置 `databases[].error` 与 `scriptTypes[].error`，而这两个数组也在签名中。无效 SQL 配置下，校验动作本身会改变被监听的字段，存在多出一次自动保存调度的路径；这属于现有行为，SET-02 测试应明确它是否需要被保留。

### 4.3 Tab 切换与查询参数深链

设置根工厂、导航状态和主进程之间共有四条进入/切换 tab 的路径：

| 路径                          | 触发                                                                                      | 实际行为                                                                                                                                                  |
| ----------------------------- | ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 新窗口初始深链                | 主进程 `createSettingsWindow(defaultTab)` 把 `/settings?tab=<id>` 写入 URL hash           | `loadSettingsConfig` 在 `getConfig` 前调用 `initTabFromQuery`，解析并校验初始 tab；无效时保持默认 `general`                                               |
| 已有窗口的 `settingsTab` 事件 | 主进程对已存在设置窗口发送 `IPC_EVENTS.settingsTab`                                       | `navigationState` 创建时注册监听；解析有效 tab 后 `flush(false, 旧 kind)`、清空前进/后退历史、设置 activeTab。**不调用 `syncTabQuery`，URL query 不更新** |
| 页面内 `route.query.tab` 变化 | hash/路由 query 被程序或浏览器改变                                                        | 非 immediate watcher；解析/校验后 `flush(false, 旧 kind)`、清空历史、设置 activeTab；因为路由是来源，不回写 query                                         |
| 菜单/前进后退/搜索定位        | `selectTab`、`goBackTab`、`goForwardTab`，或 `index.vue` 搜索定位到某行后调用 `selectTab` | 不同 tab 时先 `flush(false, 旧 kind)`，维护本地历史、设置 activeTab，再 `router.replace` 同步 query；点击当前 tab 只同步 query，不冲刷                    |

别名由 `resolveTabId` 统一处理：`database-editor → database-client`、`database → sql-generator`、`scripttype → sql-generator`、`mcp → extensions`。别名不会自动改写 URL，也不改变当前 activeTab 的最终 id 语义。

```text
selectTab / route watcher / settingsTab 监听（共同顺序）
  void flush(false, 当前/旧 kind)   // 旧 tab 对应的 kind 在调用前求值
  activeTab = 新 tab
  [菜单/前进后退路径] router.replace({ query: { ...query, tab: 新 tab } })
  [settingsTab 路径] 不更新 query
```

- 上述切换路径的 `flush(false, ...)` 都是 fire-and-forget；tab 在保存完成前就切走，错误不 Toast。后续 auto-save 仍受内部链排序保护。
- `autoSaveSignature` 不包含 activeTab，所以“切 tab 前冲刷”完全依赖上述手工调用，而不是签名 watcher。
- `settingsTab` 事件路径不更新 URL query：在事件切换后如果发生整页刷新（例如同步/托管配置重载），URL 会恢复旧 tab。
- `index.vue` 自己的 `route.query.q` 搜索状态和 `tabQuery` 属于页面组件，不经过根工厂的返回对象；搜索定位行时若触发 `selectTab`，会进入上述切 tab 冲刷链。

### 4.4 服务商卡片的显式保存

| 操作                                          | 写配置路径                                                                                                                                                         | 与自动保存的关系                                                                                                                                                                   |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 卡片内输入（密钥、自定义名称/地址、模型目录） | 仅改 `providerState` 本地 refs；卡片底部有「保存 / 还原」                                                                                                          | 这些字段不在 `autoSaveSignature` 中；`focusout` 若目标位于 `.provider-card` 内被跳过，避免卡片内失焦触发普通自动保存                                                               |
| 保存卡片 `saveProviderCard`                   | 本地校验后直接 `patchConfig({ ai: { provider, keys, base_urls, models, custom_providers? } })`；成功后 `reloadConfig()`、重新 `getAiProviders()`、刷新本卡模型目录 | 不调用 `flushAutoSave`，也不经过 auto-save chain；不刷新自动保存的 `lastSavedStates`。保存中若 `aiProvider`/模型配置变化，`aiProviderModel` watcher 可能另外把聊天默认模型写入队列 |
| 移除服务商 `confirmRemoveProvider`            | 直接 `patchConfig` 清理密钥/地址/模型，并改写 `ai.provider`、`fallback.models`（自定义服务商还写 `custom_providers`）；之后 `reloadConfig()`、重新取 providers     | 不经过 auto-save chain。`fallback.models`、`ai.provider` 属于 model payload，本地改动可能让签名变化，排入一次 model kind 的 auto-save；自动保存快照未被主动失效                    |
| 还原卡片 `cancelProviderCard`                 | 用 `savedApiKeys`/`savedBaseUrls`/已存模型目录恢复本地值，不写配置                                                                                                 | 处理未保存的 pending 服务商时可能调整 `aiProvider`；其 watcher 同样可能触发模型选择写入                                                                                            |
| 聊天默认模型选择                              | `aiProviderModel` 的 computed setter 改 provider 和模型默认值；watcher 调用 `persistChatModelSelection`                                                            | 这是显式通过 `enqueueAutoSave` 进入 auto-save chain 的聊天模型路径，成功后调用 `rememberAutoSaveState('model')`；与卡片显式保存并存                                                |
| 服务商密钥/模型测试、远端模型拉取             | 调专用 IPC 做校验/拉取并更新局部测试/模型状态                                                                                                                      | 不写配置；不属于 auto-save，输入走卡片内的显式 Save                                                                                                                                |

要点：

- 服务商卡片保存/移除在 `api` tab（`model` kind）上，但卡片内字段不属于 auto-save；而同一 tab 的对话超时、重试、月度预算、备用模型失效转移等字段在卡片区域之外，由 model kind 自动保存。**一个 tab 同时存在显式保存区和自动保存区**，这是当前行为契约。
- 主进程 `patchConfig` 具有写队列 `saveChain`，会按最新配置串行合并局部载荷（`main/services/config/config.ts`）。因此卡片直接写入和自动保存并发时，无关字段不会因旧快照互删；但重叠字段（如 `ai.provider`、`fallback.models`）仍是最后写入者生效，且自动保存的去重快照可能已经过时。
- 卡片显式保存是“用户确认才写入”的语义；当前实现不以失焦或防抖代替保存。SET-02 不能把它改成自动保存，也不能把卡片字段塞进 auto-save signature。

### 4.5 托管配置、同步、配置导入与其他写入动作

| 动作                                                                  | 前置 flush                                             | 写后行为                                                                                                              |
| --------------------------------------------------------------------- | ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| 同步预览 `runSyncNow`                                                 | `await flush(true)`                                    | 再调 `syncPreview`；如无变更直接更新同步信息，否则打开确认弹窗                                                        |
| 确认同步 `executeSync`（由 `confirmSyncNow`/`confirmForceSync` 调用） | 不再次 flush；依赖预览前的等待和模态确认               | `syncNow` 成功后刷新同步信息；若应用了远端 section，`await reloadConfig()` 后定时 `window.location.reload()`（600ms） |
| 应用/清除托管配置 `confirmManagedProfileAction`                       | `await flush(true)`                                    | `managedProfileApply`/`managedProfileClear` 成功后 `await reloadConfig()`；Toast 后 600ms 整页重载                    |
| 「立即同步」托管配置 `refreshManagedProfile`                          | **没有显式 flush**                                     | `managedProfileRefresh` 成功后 `reloadConfig()`；600ms 后整页重载                                                     |
| 配置导入 `confirmSettingsConfigImport`                                | `await flush(true)`                                    | `configImportApply` 成功后 `reloadConfig()`、Toast，800ms 后整页重载                                                  |
| 配置导出 `exportSettingsConfig`                                       | 不等待 flush                                           | 打开系统保存对话框并调用 `configExport`；当前表单是否已全部写入配置不由该动作保证                                     |
| 网络测试 `runNetworkTest`                                             | `await flushAutoSave(true, 'network')`，失败则中止测试 | 再调用网络测试 IPC                                                                                                    |
| 关闭按钮 `closeWindow`                                                | `await flushAutoSave(true)`                            | `windowClose()` 关闭当前设置窗口                                                                                      |
| 返回应用 `leaveSettings`                                              | `await flushAutoSave(true)`                            | `returnToApp()`，主进程聚焦主窗口并关闭设置窗口                                                                       |
| 最小化/最大化                                                         | 无                                                     | 窗口状态切换；不销毁页面状态                                                                                          |
| 组件卸载                                                              | `void flushAutoSave(false, autoSaveKind())`            | 先移除 `settingsTab` 监听；不等待保存完成                                                                             |
| 卡片显式保存/移除                                                     | 不先 flush 当前 tab                                    | 见 4.4；由卡片自己直接写配置                                                                                          |

- 这些动作在中文术语里有的被文档称为“强制冲刷”，但代码布尔值实际是 `force`（是否显示错误反馈）与调用方是否 `await` 两件事；上表以源码调用为准。
- 同步、托管配置、配置导入在成功应用后选择整页刷新，是为了让所有本地表单 refs 重新从配置加载，而不依赖 `configChanged` 只刷新部分全局消费者。刷新会丢弃**依赖显式保存的草稿**（例如服务商卡片输入）以及未完成的手工保存；进入这些动作前只保证当前 kind 的自动保存已等待完成，不保证卡片草稿。
- `refreshManagedProfile` 无显式 flush，`exportSettingsConfig` 不等自动保存；这两处相较其他破坏性/持久化动作是现有流程中的不一致点。
- 用户点击关闭/返回时，如果自动保存校验失败且 `force=true`，当前代码会 Toast 但仍继续执行窗口关闭/返回；这是现有“等待写入”与“阻止关闭”之间的边界，测试应明确。
- 主进程 `saveConfig`/`patchConfig` 分支成功后调用 `notifyConfigSaved`；其他成功写配置的 handler 也按各自实现调用该通知函数。保存失败时详情通过 `configLastError`/`getLastIpcError` 在强制路径上展示。

### 4.6 关闭窗口与组件卸载

- 非 macOS 的设置页在顶部渲染 `WindowControls`，其 `@close` 绑定 `closeWindow`，因此通过自定义关闭按钮会先 `await flushAutoSave(true)` 再发 `windowClose` 到主进程。返回应用的按钮走 `leaveSettings`，同样等待冲刷。
- macOS 下模板不渲染 `WindowControls`，设置窗口使用原生 `hiddenInset` 交通灯；主进程 `createSettingsWindow` 只监听 `closed`，没有在 `close` 事件中向 renderer 请求“冲刷后确认关闭”，renderer 也没有 `beforeunload` 处理器（设置页目录内无）。因此通过系统窗口按钮或进程退出关闭时，无法保证最后一次编辑已写入。
- 根工厂的 `onUnmounted` 先执行 `disposeNavigation()`，随后只有一个 `void flushAutoSave(...)`；即使某个页面卸载路径触发了它，也不会等待 IPC 完成。BrowserWindow 被销毁时不能依赖 Vue 组件卸载钩子代为刷盘。
- 主进程暴露的 `closeSettingsWindow` IPC 在渲染层当前没有调用点；设置窗口的主要关闭路径是自定义 `windowClose`/`returnToApp` 或系统关闭。以上是关闭路径上的主要数据丢失面，SET-01 只记录，不修改行为。

### 4.7 configChanged 广播与监听

主进程 `notifyConfigSaved`（`main/ipc/handlers/app.ts`）在配置写入成功后：

- 同步语言/模块状态、原生主题和窗口主题；
- 在语言变化时重建应用菜单/tray，并启动自动更新检查；
- MCP 配置变化时重载 MCP，之后应用 MCP server 与网络配置；
- 向主窗口和设置窗口发送不带负载的 `configChanged` 事件。

设置窗口中的消费者如下：

| 消费者                                    | 读取/应用内容                                                                     | 当前形态                                                                                                                                                     |
| ----------------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 设置页的 `App.vue`                        | 主题/样式/字号/字体/内容宽度/背景、语言、最近工具数、全局搜索快捷键、首次引导状态 | 通过 `onConfigChanged(loadThemeFromConfig)` 常驻监听；设置窗口同样加载 App.vue                                                                               |
| `useConfigStore`（由 `useConfig()` 持有） | 重新 `getConfig()`，更新 `config`、工具模块禁用状态等                             | General/Modules/Storage 面板通过 `useConfig()` 在 mount 时 retain、unmount 时 release；这些面板由 `v-show` 保持挂载，因此设置窗口存续期间 store 监听通常保持 |
| 设置页的 GeneralPanel                     | `app.cli_server_enabled` 等全局配置字段                                           | 走 `useConfig()` 的 store，不经过 settingsState                                                                                                              |
| 设置页的 ModulesPanel                     | `app.disabled_modules`、`app.disabled_plugin_modules`                             | 同上                                                                                                                                                         |
| 设置页的 StoragePanel                     | `app.retention`、`app.backup`                                                     | 同上                                                                                                                                                         |
| 主窗口的 `AppTitleBar`                    | 快捷键                                                                            | 只在主窗口应用壳中挂载                                                                                                                                       |
| 主窗口的 dashboard 数据                   | 配置相关展示数据                                                                  | 只在 dashboard 视图挂载                                                                                                                                      |

`settingsState` 本身不注册 `onConfigChanged`。它的本地 refs 建立于初始加载；后续配置变化通过以下路径进入本地状态：

- 服务商卡片保存/移除后显式 `await reloadConfig()` 并重新拉取 providers 与模型目录；
- 同步、托管配置、配置导入成功后 `reloadConfig()` 加延时整页 reload；
- 自己发出的自动保存/显式保存已提前更新本地 refs，通常无需回读。

因此当前监听契约是**“全局视图监听 configChanged；设置根工厂不监听，依赖显式回读/整页刷新”**。SET-02 应保持 App.vue、`useConfig` 的 retain/release 和现有显式刷新路径；不要在根工厂新增会与自动保存互相覆盖的 `configChanged` 监听。若要新增双向同步，应先由产品确认“设置窗口打开时外部写入”的合并策略，并连同下文风险单独设计。

## 5. 现有测试覆盖

本轮执行 `npx vitest run src/renderer/src/views/settings --reporter=default`（基线检查）只有 4 个文件、4 个用例，全部通过：

| 现有设置 spec                                                      | 覆盖对象         | 与根工厂/保存时序的关系 |
| ------------------------------------------------------------------ | ---------------- | ----------------------- |
| `components/ImageHostSettingsPanel/ImageHostSettingsPanel.spec.ts` | 图床面板组件     | 不测试 settingsState    |
| `components/McpSettingsPanel/McpSettingsPanel.spec.ts`             | MCP 设置面板组件 | 不测试 settingsState    |
| `components/McpServerPanel/McpServerPanel.spec.ts`                 | MCP 服务面板组件 | 不测试 settingsState    |
| `panels/ModulesPanel.spec.ts`                                      | 模块面板         | 不测试 settingsState    |

目前没有测试导入 `createSettingsState`、`createAutoSaveState`、`createNavigationState`、`useAutoSaveConfig`，也没有覆盖 `onSettingsTab`、`route.query.tab`、别名解析、`configChanged` 或托管配置/同步的等待与整页重载。`scripts/e2e-smoke.ts` 只在设置页内切换 4 个 `#/settings?tab=` 目标并断言面板文字，另外通过模块开关验证工具模块生命周期；`scripts/staging-smoke.ts` 只做 `#/settings` 与 `#/settings?tab=storage` 的路由/文字冒烟。两者都不是本报告所列保存时序、显式卡片保存、托管配置等待或 `settingsTab` 事件的自动化守卫。

全量测试基线为 297 个文件 / 2048 个用例（SET-01 未新增/修改测试，计数未变）。这证明当前代码整体可测，但不能替代设置状态契约测试。

## 6. 风险与发现

| ID  | 级别 | 发现（静态审计）                                                                                                                                                                                | 影响与建议                                                                                                                                              |
| --- | ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | 高   | macOS 原生关闭不经过 `closeWindow` 的等待冲刷；设置窗口没有 `beforeunload`，主进程也没有 close 拦截；`onUnmounted` 的冲刷仅为 fire-and-forget                                                   | 最后一次编辑可能丢失。建议单独评审修复方案（如主进程 close 握手），并与 SET-02 “保留现有冲刷路径”的验收分开；不要在 SET-02 中静默修复。                 |
| R2  | 高   | 根工厂、自动保存、深链、托管配置、卡片显式保存无自动化测试/返回 key 守卫；现有 4 个设置 spec 都停留在组件层                                                                                     | 330-key 兼容和复杂时序的重构风险高。SET-02 先补特性测试，并把返回 key/顺序快照纳入守卫。                                                                |
| R3  | 高   | 设置根工厂不监听 `configChanged`；外部窗口/主进程写入只在加载、少数显式 reload、或整页重载时进入本地状态                                                                                        | 设置窗口打开期间本地表单可能过时；下一次自动保存可能覆盖外部对同字段的修改。SET-02 保留现有监听契约，合并策略需另行产品决策。                           |
| R4  | 中   | 持久化拥有者分裂：卡片直接 `patchConfig`，自动保存走 chain，聊天模型 watcher 用 chain，同步/导入用 flush+reload；除聊天模型外没有统一失效 auto-save 快照                                        | 重叠字段的写入顺序和重复保存难以推理。主进程 `saveChain` 已避免无关字段丢失，但不能替代设置层的单一写协议；建议作为第二个边界。                         |
| R5  | 中   | `flush(false, ...)` 在切 tab/菜单/query/`settingsTab` 后立即切页且不等待、不显示校验错误；`refreshManagedProfile`/`exportSettingsConfig` 无显式 flush；卡片保存不 flush 自动保存                | 错误静默、加载期间操作或刷新前最后一次修改的保存时机依赖竞态。测试必须明确这些是保留语义还是需修复的缺口。                                              |
| R6  | 中   | 创建顺序中有多条晚绑定回边：sync/navigation/actions 在 autoSave 之前创建，navigation 的 activeTab 又反向喂给 autoSave；root 的 `onMounted`/`onUnmounted` 也在 autoSaveIo/autoSaveState 之前注册 | 当前靠生命周期时机保证不触发 TDZ；任何提前调用或拆分顺序都可能破坏启动。此回边是 SET-02 首个边界的主要目标。                                            |
| R7  | 低   | `navigationState` 内部创建并用于 activeTab 动画 watcher 的 `settingsContentRef` 没有经根工厂返回，`index.vue` 的 setup 也没有解构它；模板却用 `ref="settingsContentRef"` 声明                   | 静态路径上模板 ref 无法连到导航状态内部 ref，切 tab 的动画 watcher 很可能始终看到空元素。属于早先拆分留下的 ref 契约缺口；应单独确认/修复并补组件测试。 |
| R8  | 低   | `settingsTab` 事件路径只改 activeTab，不调用 `syncTabQuery`；URL query 与当前 tab 可能漂移                                                                                                      | 事件切换后再整页 reload（例如同步/托管配置后）可能回到旧 tab；补一个事件→query→reload 测试，并决定是否同步 query。                                      |
| R9  | 低   | `watch(autoSaveSignature)` 不含 activeTab；切 tab 的 flush 全靠 navigation/actions 手工调用；`getSqlGroupError` 会改写签名中的 error 字段；`aiProviderModel` 另有不等防抖的 watcher             | 这些是当前时序的一部分，也是最容易在拆分中丢掉的细节。特性测试应覆盖它们，不能把“未显式测试”当“无需保留”。                                              |
| R10 | 低   | root 与域工厂大量无类型对象解构（`noImplicitAny: false`），面板以 `as any` 注入 330-key 扁平对象                                                                                                | 重命名/漏传不会在编译期报错；需要至少用返回 key/解构集合快照做数据契约守卫，而不是只靠代码审查。                                                        |

### 补充：当前根工厂/上下文的结构性观察

- 330 个返回 key 与两个未消费 key 是当前公共面。由于没有任何类型接口或测试，SET-02 需要先补“key 集合 + 顺序”的特性测试；不能用 TS 类型重构替代行为兼容检查。
- `autoSaveState` 的 106 个入参和 `loadSettingsConfig` 的 119 个依赖说明：新增设置项通常需要跨 4 处以上同步。未来若合并域对象或重构依赖传递，应先保留当前解构/去重/就绪行为，再逐步收窄。
- `settingsContentRef` 的断链不属于保存链路，但它说明“域工厂返回 ref 后由父组件手工转发”的约定本身容易漏；SET-02 若拆生命周期/导航，应把它纳入模板 ref 绑定测试，而不是继续依赖隐式约定。

## 7. SET-02 拆分建议

### 7.1 候选边界

| 候选                                                                                                              | 收益                                                                                           | 主要风险                                                                 | 建议                                                                           |
| ----------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------ |
| A. 设置生命周期与保存协议编排                                                                                     | 直接命中最大耦合：load→seed→ready、晚绑定 flush、切 tab/关闭动作的冲刷、卸载兜底；让时序可测试 | 触及所有保存调用方和启动顺序；现有测试为零                               | **建议作为首个边界**；先补特性测试，再显式引入稳定的 flush 端口/生命周期所有者 |
| B. 服务商/模型持久化接缝                                                                                          | 解决 explicit save vs auto-save 的多写 owner、快照失效和跨源模型写入问题                       | 需要保留卡片显式保存、主进程 merge、聊天模型 watcher 的行为；与 A 有依赖 | A 之后的第二个高优先边界                                                       |
| C. 配置加载编排 + 域对象依赖收窄                                                                                  | 降低 119 依赖和对象展开的隐式契约；明确加载失败/ready 策略                                     | 初始化顺序和请求阶段影响行为；需要先有测试                               | 在 A/B 之后再收敛，首刀不混入                                                  |
| D. 根工厂内的小域 helper（`applyAiPreset`、快捷键派生项、配置传输 refs）                                          | 低风险、容易测试、根工厂更短                                                                   | 对保存时序和主要依赖回边帮助有限                                         | 后续维护性清理，不作为首个边界                                                 |
| E. 既有缺口修复（macOS 关闭冲刷、`settingsTab` query 同步、`settingsContentRef` 绑定、外部 `configChanged` 合并） | 直接改善正确性/体验                                                                            | 都是行为变更，且与结构拆分的目标不同                                     | 单独决策/验收，不夹带进 SET-02 首刀                                            |

### 7.2 第一个边界：设置生命周期与保存协议

建议把它定义成单一的“生命周期/保存协议所有者”，而不是再拆出一堆小工具：

- **纳入**：根工厂的 `onMounted`/`onUnmounted` 生命周期注册、`loadSettingsConfig` 的依赖装配与调用、`autoSaveIo` 的创建/传递、load→seed→ready 握手、`disposeNavigation` 与卸载冲刷，以及给 navigation/sync/actions 使用的稳定 flush 端口。晚绑定的 `(immediate, kind) => flushAutoSave(...)` lambda 应收敛为显式的端口对象（创建时存在、autoSave 创建后绑定）；调用方不再各自捕获一个尚未初始化的值。
- **明确排除**：`autoSaveState` 的 payload/签名/校验/kind 映射，provider 卡片显式保存，sync/托管配置/导入的业务流程，tab/route 解析与历史，`configChanged` 的全局监听，以及任何 UI 组件或依赖变更。
- 为了处理 `activeTab` 与 `flush` 的循环，优先让 flush 端口显式绑定；如果实现仍需调整创建顺序或拆出轻量的 activeTab/tab-kind 核心，应把它作为这个边界的依赖倒置工作，而不是在 SET-02 中同时重写导航语义。`createSettingsState()` 的 330 个返回 key/顺序和现有保存种类保持不变。
- 生命周期所有者应明确区分“挂载时 load/seed/ready”和“卸载时 best-effort 冲刷”；它不负责修复 R1 的 macOS 原生关闭缺口，后者需要主进程关闭握手等独立设计。

### 7.3 前置：特性测试清单

SET-02 开始编码前，先用现有 Vitest、@vue/test-utils、Pinia 和测试路由建立可挂载 harness（mock `@/ipc`、`useToast`/路由，fake timers），至少钉住：

1. `createSettingsState()` 返回对象自身的 key/顺序与 7 个域工厂的注入面；新增/重命名 key 会失败。
2. 初始 `?tab=`（含四个旧别名）、无效 tab、router query watcher、有效/无效 `settingsTab` 事件，以及卸载后 `settingsTab` 监听释放。
3. 7 个 kind 的 tab 映射、payload 顶层字段、校验失败的阻止与 Toast 条件、400ms 防抖、输入聚焦跳过、`force` 语义、去重快照、ready 前不写配置、seed 后不产生初始写入。
4. 切 tab/query/事件时按旧 kind 冲刷但不阻塞切页；`focusout` 正常冲刷与 `.provider-card` 内跳过；`aiProviderModel` watcher 的排队与快照更新。
5. 服务商卡片保存/移除/还原的直接写入、刷新后模型目录与 provider 状态、与 pending model auto-save 的顺序关系，以及主进程 `saveChain` 的集成断言。
6. 同步预览、同步确认、托管配置应用/立即同步/取消、配置导入的显式 flush 与整页重载时序；如决定修复现有缺口，应先加失败测试再改。
7. `App.vue`/`useConfig` 的 `configChanged` 监听保留，以及设置本地 refs 不被意外监听改变；模板 ref（`settingsContentRef`）绑定必须被组件测试覆盖。

这些测试是 SET-02 的行为守卫，不应与重构同一次提交中同时改变期望。已知缺口（R1/R5/R7/R8 等）如果产品决定修复，应先有独立行为决定和测试，不与“本次只是拆边界”混在一起。

### 7.4 SET-02 验收划线

- 330 个返回 key 名称/行为/顺序不变；7 种保存 kind、payload 字段、校验失败顺序、400ms 防抖、ready 规则和 `force` 反馈语义不变。
- tab 切换/关闭/卸载前的既有冲刷路径与托管配置/同步/导入的 reload 语义不变；不引入新的公共 UI 组件或依赖。
- 新增关于根工厂/自动保存/深链/卡片显式保存的测试通过，且不把现有缺口静默变成“已修复”或“已忽略”。
- 每条现有缺口若需要修复，单独以行为变更评审；本报告不授权在 SET-02 中顺手修改。

## 8. 验证与限制

- SET-01 为审计任务：未修改运行时代码，未新增/修改测试，未提交。
- 本轮执行的基线检查：`npx vitest run src/renderer/src/views/settings --reporter=default` → **4 个文件 / 4 个用例通过**。
- 全量验证：本轮复跑 `npm run format:check`、`npm run lint:check`、`npm run typecheck`、`npm run check:structure`、`npm run check:docs`，全部通过；`check:docs` 运行了全量 **297 个文件 / 2048 个用例**并确认文档计数一致。SET-01 未新增/修改测试，因此计数未变。
- 本报告没有运行真实设置窗口的 macOS 原生关闭、托管配置整页重载或 `settingsContentRef` 动画实验；相关判断来自源码路径，属于静态发现，需要按第 7.3 节补测试确认。
- 静态计数会随 SET-02 改动而变化；本报告不替代源码或测试契约。迁移后应更新本报告的状态说明，并在执行清单记录新的基线/验证结果。
