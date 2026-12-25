# components/ 分层与复用规则

全局 UI 设计规范见 [.agents/rules/ui-design.md](../../../../.agents/rules/ui-design.md)；本文件是该目录的就近版本，覆盖四层边界、通用化与尺寸。

`components/` 按耦合度递进分为四层，目录即边界；只能放在同一层内的组件不得向上混合：

| 层                     | 判定标准                                                                                                                                                                               | 允许依赖                                                                     | 典型组件                                                                                                               |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `components/base/`     | 与业务、运行环境无关的 UI 原子与基础交互件；只用 Vue、i18n、设计 token 与通用工具，可原样搬到任意 Vue 项目                                                                             | 同层组件                                                                     | `AppButton`、`AppInput`、`AppSelect`、`AppIcon`、`RadioOption`、`EmptyState`、`Toast`、`MessageDialog`、`HoverPopover` |
| `components/layout/`   | 纯页面骨架与分栏把手；不发起业务请求。应用壳层导航已上移 `business/AppShell`、`business/AppTitleBar`、`business/SplitPane`；`SplitPicker` 通过 props/emits 接收分栏状态，不依赖 router | `base`、`electron`                                                           | `PageLayout`、`SplitHandle`、`SplitPicker`                                                                             |
| `components/business/` | 带业务语义、跨页面复用的组件（聊天、数据库、Markdown、扩展、模型选择、全局搜索等）                                                                                                     | `base`、`layout`、`electron`（另可依赖 `@/ipc`、`@/composables`、`@/utils`） | `SearchModal`、`InlineAiDialog`、`FileExplorer`、`SendToMenu`、`MarkdownEditor`、`business/SettingModelPicker`         |
| `components/electron/` | 桌面能力边界组件：窗口控制、系统通知、自动更新等；集中封装 preload 桥、平台判断与 Web 降级                                                                                             | `base`（另可依赖 `@/ipc` 的平台标记与能力方法）                              | `WindowControls`、`NotificationCenter`、`UpdateDialog`                                                                 |

- **`electron/` 单独隔离的原因**：
  - 可测试性：系统能力只在这几个组件里绑定 IPC 监听与生命周期，测试可整体 mock `@/ipc`，不必在业务组件里逐个打桩
  - 安全审查入口：窗口、通知、更新等特权能力有固定清单，审查 sender 校验、参数校验与降级路径时逐项过一遍即可
  - Web / 桌面双端降级：桥不存在时由本层统一隐藏或禁用相关入口（`platform === 'web'`），不把 `if (!window.electronAPI)` 散落到业务组件
- **放置原则**：
  - 按使用方与依赖决定位置，而不是按外形：同样"长得像按钮"，只有无业务语义、无 IPC 依赖的才进 `base`
  - `base` 严格控制膨胀：先在单个页面验证，至少两个以上场景复用后再下沉；新增 `base` 组件前先评估扩展已有组件
  - Electron 能力必须经 `electron/` 层（或 `@/ipc`）封装，业务组件禁止直连 `window.electronAPI`；全渲染层唯一 IPC 桥接点是 `src/renderer/src/ipc/index.ts`；`api/` 仅承载 HTTP 请求
  - 就近放置优先于过早抽象：单页或单功能组件留在 `views/<page>/components` 或层内专用目录，出现第二个使用方后再上移
  - 页面子树/层内专用件不进入公共出口：`FilePropertiesDialog`、`SplitPicker`、`MarkdownEditor` 仅层内或按路径直引；`SqlEditor`、`SqlHighlight`、`QueryChart` 位于数据库页面子树；设置页私有面板位于 `views/settings/components/`，避免把页面专用件提升进公共包
- **统一出口与命名**：
  - `components/index.ts` 只导出跨目录复用的组件：页面与壳层统一 `import { AppButton, MessageDialog } from '@/components'`；层内组件之间一律直引具体路径（如 `import AppIcon from '@/components/base/AppIcon/AppIcon.vue'`），禁止引用公共出口以免形成循环依赖
  - 文件与组件名统一 PascalCase 且同名（`AppButton.vue` ↔ `<AppButton>`）；`base` 层新增组件建议 `App` 前缀（历史通用件 `Toast`、`MessageDialog`、`EmptyState` 保持现名）
  - `electron` 层命名体现能力而非实现：用 `WindowControls`、`NotificationCenter`、`UpdateDialog`，不用 `IpcBridge`、`ElectronApiWrapper` 之类的实现名
  - CSS Module 类名必须 camelCase（`styles.titleBar`）；`:global(...)` 仅保留稳定的跨组件公共钩子
- 组件 Props/Emits 必须使用类型声明（`defineProps<XxxProps>()` / `defineEmits<XxxEmits>()`），`types.ts` 只含类型且由文件夹 `index.ts` 导出；禁止运行时 `defineProps({...})` / `defineEmits([...])`
- 组件有独立 CSS Module、专属 composable、私有子组件或测试时，必须收敛为同名 PascalCase 文件夹（`AppInput/AppInput.vue` + `style.module.scss` + `index.ts`）；`electron/` 组件还必须带 `mock.ts` 与 `*.spec.ts`
- `tests/componentLayers.spec.ts` 静态守卫四层目录、依赖方向、禁止 `base` 依赖路由 / IPC、禁止组件直连 `window.electronAPI`，并校验 `index.ts`、文件夹入口与 electron mock/spec 一致

## 通用组件与 size 五档

- 两个及以上页面出现相同或近似的结构、交互或视觉，必须抽成通用组件；已有组件优先扩展（可选 props / slots / 事件，默认值保证现有调用不变），禁止复制组件、页面覆盖样式或页面专属特判
- 所有通用组件通过 `size` prop 支持 `xl | lg | md(默认) | sm | xs`，根节点输出 `is-*` 修饰类；档位只影响高度、字号、内边距与图标大小（40/36/32/28/24 + 字号/图标），尺寸取自 token
- 现存通用组件（`AppIcon`、`AppButton`、`AppInput`、`AppTextarea`、`AppSelect`、`AppCheckbox`、`AppSwitch`、`AppColorPicker`、`AppRangeSlider`、`AppFilePicker`、`AppDateTimePicker`、`RadioOption`、`MessageDialog`、`SettingModelPicker`、`HoverPopover` 等）在被修改或复用时补齐 `size`；新增通用组件必须一次实现五档
- 模板不得渲染原生表单控件（唯一例外 `views/database/components/TypedCellInput.vue`），`tests/sharedControls.spec.ts` 扫描全量 `.vue` 模板做静态守卫
- 图标统一 `<AppIcon name="…" />`（`src/renderer/src/icons/index.ts` 命名图标集，24×24、`fill="none" stroke="currentColor"`、`stroke-width: 2`、圆角端点），禁止复制内联 SVG；导航/工具入口图标取 `navTools.icon`
- 各控件的可选能力清单（`AppButton` variant/size/icon/type/ref、`AppInput` 前后缀/clearable/mono/align/plain/fieldClass、`AppSelect` 选项描述/tone/searchable/block 等）以 [ui-design.md](../../../../.agents/rules/ui-design.md#通用组件复用与尺寸) 为准，扩展时同步更新该节与测试

## 常见反模式

| 反模式                                                           | 问题                                                  | 修正                                                        |
| ---------------------------------------------------------------- | ----------------------------------------------------- | ----------------------------------------------------------- |
| 业务组件里直接调用 `window.electronAPI.*` 或监听挂载在桥上的事件 | 绕过统一封装与降级，权限面无法审查，测试需要逐处 mock | 经 `electron/` 层组件或 `@/ipc` 调用                        |
| 把数据库页专用的 `SqlEditor`、页面私有弹窗放进公共层并导出       | 单页依赖污染公共包，CodeMirror 等重依赖被提升到首屏   | 留在 `views/<page>/components`，必要时按路径直引            |
| 只在一个页面用过的组件因为"看起来通用"就放进 `base/`             | `base` 膨胀，props 里出现页面特判，层间开始反向引用   | 先页面内验证，两个以上场景复用后再下沉                      |
| 页面里复制一份 `AppButton` / `AppInput` 并覆盖高度、内边距       | 双实现漂移，焦点态与主题失效                          | 扩展通用组件的可选能力，用 `size` 五档表达差异              |
| 层内组件 `import { AppIcon } from '@/components'`                | 与公共出口循环依赖，破坏按层拆分与按路由分包          | 直引 `@/components/base/AppIcon.vue`（文件夹入口）          |
| 在业务组件里写 `if (window.electronAPI)` 做 Web 降级             | 降级逻辑散落各处，桌面 / Web 行为不一致               | 由 `electron/` 层集中判断，桥缺失时隐藏或禁用并给出替代入口 |
