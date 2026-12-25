# UI 设计规范

整体风格：紧凑、克制、主题化的桌面工具界面。信息优先、装饰最小；配置项统一为「标签 + 副说明 + 右侧控件」横向行；同类场景复用设计系统，不引入一次性样式。

组件分层与四层目录（`base/layout/business/electron`）见 [src/renderer/src/components/AGENTS.md](../../src/renderer/src/components/AGENTS.md)；设置页的页面级约定见 [src/renderer/src/views/settings/AGENTS.md](../../src/renderer/src/views/settings/AGENTS.md)；数据库页面见 [src/renderer/src/views/database/AGENTS.md](../../src/renderer/src/views/database/AGENTS.md)。

## 样式分层与设计 token

| 层级 | 技术 | 职责 | 位置 |
| --- | --- | --- | --- |
| 全局层 | 纯 CSS + CSS 变量 | 桌面端重置、字体、滚动条、主题变量 | `styles/global/*.css`，入口 `styles/global.css` |
| 工具层 | SCSS | 编译期变量、mixin（窗口拖拽、省略号、焦点环、断点、滚动条） | `styles/scss/_variables.scss`、`_mixins.scss`、`_index.scss` |
| 组件层 | `<style scoped lang="scss">` | 大多数业务组件的默认样式 | 各 SFC 内联或同目录 `styles/*.scss` |
| 隔离层 | CSS Modules（`.module.scss`） | 需要硬隔离的基础组件与布局；壳层/标题栏已上移 `business/`，AppButton/AppSwitch 复用全局 `.btn*`/`.switch` 设计系统为例外 | `components/base/*.module.scss`、`components/layout/*.module.scss` |

- 全局层只放跨页面、与组件无关的规则；颜色必须走 CSS 变量，不写死浅色/深色
- 工具层变量与 mixin 由 Vite `additionalData` 自动注入，组件 SCSS 无需手动 `@use`
- 隔离层模板通过 `$style.camelClass` 绑定；需要被全局布局或页面组合命中的根类（`app-shell`、`shell-main`、`page-layout`、`app-input`、`app-select`、`app-color-trigger`、`split-handle`、`empty-state`）同时保留稳定原始类
- 基础控件（`AppButton` 的 `.btn`、`AppSwitch` 的 `.switch`、`input-field`、`radio-option`）属于全局设计系统，保持全局类，不得在页面里复制或覆盖
- CSS Modules 内部类不得再被外部 CSS / `querySelector` 直接依赖；组件内部查询须使用 `useCssModule()` 返回的类名

### 设计 token（`src/renderer/src/styles/global/tokens.css`）

- 字号（均乘 `--font-scale`）：`--font-size-xl` 24 / `lg` 18 / `md` 16 / `base` 14 / `dense` 13 / `sm` 12 / `xs` 11；等宽字体统一 `--font-mono`
- 图标：`--icon-size-*`（48/32/24/20/16/14）；通用线性图标用 `components/base/AppIcon.vue`（`icons/index.ts` 命名图标集，默认 `stroke-width: 2`、圆角端点），禁止再复制内联 SVG；工具入口图标仍取 `navTools.icon`
- 控件高度：`--control-height` 32px、`-xl` 40px、`-lg` 36px、`-sm` 28px、`-xs` 24px
- 圆角：`--radius-xs` 4 / `sm` 6 / `md` 8 / `lg` 12 / `pill` 999；阴影 `--shadow-sm/md/lg/glow`；动效 `--motion-*`（fast120/base160/panel180/slow220，复合 `--transition-fast/normal/slow`）；加载 `--spinner-*`
- 主题管道：`styles/global/themes.css` 定义 5 种配色风格（sapphire/forest/mint/bee/parchment）各 34 个 `--p-*` 键 × light/dark，并在 `:root[data-theme-style]` 把语义变量（`--accent-color`、`--accent-rgb`、`--primary-*`、`--surface*`、`--bg-*`、`--text-*`、`--border-*`、`--glass-*`、`--shell-*`、`--editor-*`、`--code-bg`、`--slider-fill`、`--expression-*`）重定向到 `--p-*`；新增语义颜色必须同时补 5 风格 × light/dark 键值，杜绝未定义引用（如曾出现的 `--danger-*` 应写 `--error-color` / `--error-rgb`）
- 强调色 `--accent-color`（品牌紫）仅用于焦点、选中、主按钮与小面积强调；success / warning / error/info 仅表达对应语义
- 禁止页面内硬编码字号、圆角、颜色、阴影；禁止硬编码浅色，颜色必须走主题变量，保证暗色主题可用
- 允许的局部颜色例外（须以自包含调色板 / 数据映射形式提供，不随主题切换）：Markdown 预览排版调色板（`--md-*`）、代码编辑器的明暗语法主题映射、服务商与工具品牌标识、图表与用量可视化、装饰性插图、主题/外观预览色板、导出物固色（独立 HTML、微信排版等离线产物）、可配置数据调色板（工作区分组色、连接标记色等）；新增例外须说明理由
- 动画必须尊重 `prefers-reduced-motion: reduce`

## 字号层级

| 层级     | 规格                                                                        |
| -------- | --------------------------------------------------------------------------- |
| 页面标题 | 工具页 h1 `--font-size-lg` / 600；设置页 h2 `--font-size-md` / 600–650      |
| 分组标题 | `--font-size-base` / 600                                                    |
| 行标签   | `--font-size-dense` / 500 / 主文字色                                        |
| 描述文字 | `--font-size-sm` / 400 / `--text-tertiary` / 行高 1.5                       |
| 辅助标签 | `--font-size-xs` / 400 / `--text-tertiary`（标签、副标题、等宽标识）        |
| 字段标签 | `--font-size-xs` / 600 / `--text-tertiary`（表单字段行统一 `.field-label`） |

描述文字直接展示在标签下方，**不用问号图标折叠**。

## 页面壳层与布局

- 主窗口 = 自绘标题栏（`AppTitleBar` + `WindowControls`）+ 注册表驱动的左侧导航（`AppShell`）+ 内容区；工具页统一使用 `components/layout/PageLayout/PageLayout.vue`
- `PageLayout`：页头（图标 + 标题 + 副标题，右侧 `header-extra`）+ 可选工具栏（`actions` 插槽）+ 可滚动内容区；≤900px 左右内边距收紧
- 设置页（`views/settings/index.vue`）：左侧菜单（返回应用 + 搜索框 + 分组标签）+ 内容区；页头（标题 + 一句说明）与标签内容固定按「标准」宽度展示（`max-width: 1120px` 居中收敛），不随外观设置中的内容宽度（宽 / 标准）变化
- 设置页左侧搜索按标签名 / `keywords`（`src/shared/settingsTabs.ts`）/ id 过滤，无匹配显示「没有匹配的设置项」；命令面板的设置项与外部深链统一用 `?tab=<id>`，`Settings` 监听 `route.query.tab` 切页前先冲刷自动保存（`database-editor` / `database` / `scripttype` / `mcp` 等旧别名仍可解析）
- 设置标签顺序按功能分组：通用/外观/快捷键 → 模型/AI 助手/网络 → 数据库客户端/SQL 脚本生成/图床配置 → 扩展管理/关于；新增标签按语义插入对应分组，不追加到末尾
- 页面根容器负责 `min-width: 0` 与滚动，不得用 `overflow-x: hidden` 掩盖真实的横向溢出；标准滚动容器（`page-content` / `nav-scroll` / `settings-content`）可同时锁定横向滚动，用于抑制滚动链与横向回弹，不视为掩盖溢出
- 页面内容（面板）顶部紧贴页头 / 工具栏，左右铺满内容区，不再保留页面级内边距：`page-body` 统一 `padding: 0 0 20px`；工作台页面交由自身布局铺满（`PageLayout` 内容区无内边距，数据库 `.main-content` 无边距，文件管理 `.file-explorer.page .fx-body` 仅保留底部留白）；Dashboard / Markdown / 公众号排版 / 扩展市场 / 知识库 / 设置内容区同规则。面板内部留白负责可读性，页面级只保留底部 16–20px 留白；不得再引入 `content-inset` 之类的页面级左右 / 顶部边距
- 设置页左侧菜单项悬停与主界面侧栏 `.nav-item` 完全一致（`--shell-hover-bg` 背景 + `--shell-text-strong` 文字，未选中项不得改用强调色调）；选中项维持 `--shell-active-bg`；无论展开还是折叠为图标模式，菜单项（含「返回应用」）与左上角导航按钮（展开/收起、后退、前进）的名称提示统一用原生 `title`（展开态同样生效，不接入自定义浮层）
- 侧栏导航项处于选中态（`--shell-active-bg` 实底）时，行内图钉按钮改用 `--shell-active-text` 着色，不得继续用 `--accent-color`，否则图钉与选中背景同色不可见
- 渲染层配置异步加载：`useConfig` 初始为 `null`，首屏嵌套读取一律可选链 + 默认值，未加守卫的首屏读取会中断路由过渡链导致整窗空白

## 通用控件

- 开关一律用 `AppSwitch`（基于全局 `.switch` 主题，36×20 轨道 + 滑块）；多选 / 勾选场景使用 `AppCheckbox`（基于 `styles/global/controls.css` 全局复选框主题），禁止自定义外观或退回 `accent-color`
- 复选框内置未选 / 选中 / 半选（`indeterminate`）/ 聚焦 / 禁用状态，整表或分组全选可用半选表达，不得另造选中图标或伪元素勾选
- 单选场景一律用 `components/base/RadioOption.vue`（`v-model` + `value`，变体 `default | block | pill`），主题样式来自 `styles/global/controls.css` 全局 `input[type='radio']`；禁止直接写裸 `input[type='radio']` 或 `accent-color`
- 按钮一律用 `AppButton`（`variant` 取 `primary/secondary/ghost/warning/danger`，默认 secondary；`size` 五档；`icon` 渲染 `.btn-icon`），同区域高度一致，主操作每屏至多一个；渲染层不得再写 `<button class="btn …">`
- 输入框统一用 `AppInput`（单行）/ `AppTextarea`（多行）：内置 `.input-field` / `.app-textarea` 基础样式与五档尺寸，可选前后缀、清除、等宽、对齐等能力；页面不得裸写基础输入样式或在页面覆盖高度 / 边框 / 焦点环，也不得直接写原生 `<input>` / `<textarea>`（唯一例外：数据库单元格编辑器 `TypedCellInput`）；密码类输入配「显示 / 隐藏」按钮
- 下拉一律用 `AppSelect`（选项说明、禁用项、键盘操作），工具条等紧凑场景传 `size="sm"`，整行占满时传 `block`；渲染层不得再写原生 `<select>`（唯一例外：`TypedCellInput`）；设置页与业务页共用同一实现，模型选择另用 `SettingModelPicker`
- 颜色、范围滑块、文件选择、日期/时间分别用 `AppColorPicker` / `AppRangeSlider` / `AppFilePicker` / `AppDateTimePicker`，不得在页面直接写对应原生输入
- 边框规则：卡片外框实线 `1px solid var(--border-color)`，卡片内部分隔线（分组头底部、行与行之间）用 `1px dashed var(--border-color)`
- 交互元素必须有 `:focus-visible` 焦点样式；纯图标按钮必须带 `title` / `aria-label`
- 通用控件的尺寸统一走「通用组件复用与尺寸」一节的 `size` 五档（`xl/lg/md/sm/xs`），页面不得再写局部高度 / 字号覆盖
- 控件能力不足以满足需求时，必须按该节的通用化要求处理：优先为控件补充可选能力（props / slots / 事件）实现，禁止在页面里复制控件、覆盖基础样式或写一次性特判

## 设置页设计系统

```html
<section class="setting-section">
  <div class="setting-section-head">
    <h3 class="setting-section-title">分组标题</h3>
    <span class="setting-section-desc">分组说明</span>
  </div>
  <div class="setting-section-body">
    <div class="setting-row">
      <div class="setting-row-text">
        <span class="setting-row-label">标签</span>
        <span class="setting-row-desc">说明文字</span>
      </div>
      <div class="setting-row-control"><!-- 控件右对齐 --></div>
    </div>
  </div>
</section>
```

- 行网格 `minmax(200px, 320px) 1fr`；修饰类 `is-top`（控件较高时顶端对齐）、`is-block`（描述与控件各自成行，用于主题、选项网格等大控件区）
- 嵌入卡片的行（`.provider-field > .setting-row` 等）自身无内边距，由卡片体提供间距
- 断点：≤900px 卡片内嵌套行先堆叠；≤720px 全部行堆叠、控件左对齐并占满宽度
- 设置页样式为 scoped；子组件需要同一视觉时，在组件内用 token 提供等价样式，不得依赖父组件作用域
- 面板样式集中在 `views/settings/styles/settings.css`，以 `@scope (.settings-layout)` 限定；面板组件不得再写 `<style scoped>`（页面级约定见 [views/settings/AGENTS.md](../../src/renderer/src/views/settings/AGENTS.md)）

## 服务商卡片

模型页与图床配置共用同一卡片模式：

- 可折叠卡片：头部 = 名称 + 等宽标识 + 状态标签（已配置/未配置、当前/默认、自定义、未保存）+ 文档链接 + 「编辑 / 收起」；展开动画用 `grid-template-rows: 0fr → 1fr`
- 展开体 = 服务商说明 + 横向字段行（密钥、地址、仓库等）+ 校验提示（如「还需要填写：…」）+ 连通性测试结果
- 卡片底部操作：左侧放测试等次要操作，右侧 `还原`（secondary）与 `保存`（primary）；破坏性操作（移除服务商）置最左并使用 `btn-danger`
- 无未保存改动时禁用还原/保存；保存只写入当前卡片，不连带其他卡片的未保存内容
- 新增服务商配置必须复用该卡片结构，不另起一套表单样式

## 设置项保存与校验

- 设置页默认自动保存：开关、下拉选择后自动保存（约 400ms 防抖）；文本输入在失焦时保存；切换标签、关闭设置页、组件卸载前强制冲刷
- 按标签分组保存，并以状态快照去重；输入过程中不写盘，避免频繁触发配置副作用
- 每组保存前校验（如温度区间、代理地址格式、脚本重名等）：非法值阻止该组保存，强制冲刷时以 Toast 提示
- 服务商、图床等卡片保留显式「保存 / 还原」，卡片内编辑不随设置页自动保存
- 自动保存成功默认静默；卡片保存与失败场景必须有可见反馈

## 下拉与选择控件

- 设置页禁止使用原生 `<select>`、`datalist`（系统弹层无法主题化，长列表卡顿）
- 单选下拉统一用 `components/base/AppSelect.vue`（选项支持标题 + 副说明、图标与色调，当前项打勾，支持键盘方向键 / Enter / Esc；选项达到 8 项自动开启搜索，也可用 `searchable` 强制开关）
- 模型选择用 `components/business/SettingModelPicker/SettingModelPicker.vue`（`provider:model`，输入即过滤、允许自由文本、无匹配时提示）
- 弹层统一 Teleport 到 `body`、`position: fixed`、z-index 1200，宽度跟随触发器，空间不足自动向上翻转；Esc / 点击外部 / 弹层滚动均关闭；弹层内容超出可用空间时内部滚动，不得超出窗口（见「浮层、菜单与弹窗定位」）

## 主题与字体缩放

- 配置键：`appearance.theme`（system/light/dark）、`appearance.theme_style`（sapphire/forest/mint/bee/parchment）、`appearance.font_size`（small/medium/large/xlarge），经 `src/main/services/config/` 归一化，由 `src/renderer/src/utils/theme.ts` 应用到 `<html>` 的 `data-theme` / `data-theme-style` / `data-font-size` 与 `--font-scale`
- 切换字体大小时临时设置 `data-font-size-changing` 以关闭过渡，不得移除该保护
- 新增影响窗口外观的配置必须调用 `refreshWindowTheme()`（`src/main/windows/index.ts`，setBackgroundColor + 标题栏 overlay）；主进程窗口底色为 light/dark 固定近似值，标题栏自绘走 `--shell-*` 变量随风格变化
- `appearance.content_width`（`standard|wide`）只作用于工具页（`html[data-content-width] .page-layout`）；设置页内容区恒为 1120px
- Markdown 预览内容主题（`data-md-theme`）默认跟随全局主题（全局 dark → `dark`，否则 `paper`），用户可在 Markdown 页自选覆盖，属设计内的默认联动

## 反馈、空态与弹窗

- Toast 全局唯一实现（`components/base/Toast.vue`，success/error/warning/info/loading），文案短、单一职责
- 空态与加载态居中展示；空态应给出下一步入口（按钮或跳转设置）
- 确认与消息弹窗统一用 `components/base/MessageDialog.vue`，禁止 `window.confirm / alert / prompt`；关于、更新、插件安装等弹窗沿用设计系统
- 首次启动引导用 `components/business/OnboardingDialog.vue`（每台设备一次，受 `app.onboarding_done` 门控；配置推断以 `first_launch_done === true` 识别老用户，升级后不再弹；Esc / 「跳过引导」即关闭）：卡片直达模型、数据库客户端、扩展管理与全局搜索，任一动作都写入 `app.onboarding_done`
- 危险操作使用 `btn-danger` 并在文案中说明后果
- 含表单输入或编辑项（新建、编辑、配置、参数录入、提示词等）的弹窗，不得因点击遮罩、失焦、滚动而自动关闭；必须由用户显式关闭（关闭 / 取消 / 保存按钮或 Esc）。只读查看、搜索 / 命令面板等无编辑内容的弹窗才允许点外关闭
- 使用 `v-modal-shell` 的输入型弹窗必须传 `{ onClose, closeOnOutside: false }`（指令默认点外关闭）；非指令弹窗不得在遮罩上绑定 `@click.self` 关闭
- 输入型弹窗必须提供显式关闭入口（关闭 / 取消按钮），不得只依赖点外关闭或 `Esc`

## 功能页与配置分离

- 功能页只承载操作与结果，配置集中在设置页对应标签（如 图床 页面只做上传与历史，服务商配置在 设置 → 图床配置）
- 配置缺失时，功能页给出引导入口（跳转到 `/settings?tab=...`），不在功能页重复配置表单

## 动效

- 统一使用 `--motion-*` token；页面/标签切换、卡片展开、Toast 进出场保持 150–250ms
- `prefers-reduced-motion: reduce` 下关闭所有非必要过渡与动画
- transition 不得使用 `all`；`--transition-*` 是复合整值，不得写成 `属性 var(--transition-*)`，也不要把宽高/间距/布局属性纳入通用 transition token。布局位置变化优先 transform/opacity；宽度、进度条、拖拽柄与卡片 `grid-template-rows` 折叠等明确例外见 [MOTION-02 整改报告](../../docs/engineering-baselines/motion-02-remediation.md)
- >250ms 仅限功能性加载/运行/流式指示或经产品确认的定位反馈，且必须提供 reduced-motion 停止/静态兜底；JS `scrollIntoView/scrollTo` 同样在 reduce 时使用 `auto`。功能性例外清单与验证见 [MOTION-02 整改报告](../../docs/engineering-baselines/motion-02-remediation.md)

## 浮层、菜单与弹窗定位

- 所有浮层（下拉、菜单、右键菜单、气泡卡片、对话框）必须完整留在窗口可视区内，任何情况下不得超出窗口被裁切
- 默认在浮层根节点加全局指令 `v-clamp-viewport`（实现见 `src/renderer/src/utils/clampViewport.ts`，在 `main.ts` 注册）：以 8px 为边距，越界时用 `translate` 平移回窗口内，超出可用宽高时收缩 `max-width / max-height` 并允许内部滚动；挂载后延迟 120ms 与窗口 `resize` 时重新校正；可选参数覆盖边距，如 `v-clamp-viewport="12"`
- 校正类供方向相关样式使用：`is-clamped-x` 表示右缘越界已向左平移（数据库子菜单改为向左展开、箭头翻转），`is-clamped-y` 表示下缘越界已向上平移（子菜单改为向上展开）
- 自带定位能力的组件（`AppSelect.vue`、`SettingModelPicker.vue`、`HoverPopover.vue`）已在内部完成视口约束，不得再叠加该指令
- 模态对话框内容超高时在卡片内滚动：`max-height: calc(100vh - 32px); overflow-y: auto`，不得压缩内边距或截断内容
- 整屏模态层（overlay 铺满窗口的对话框）以卡片 `max-height` 内部滚动等价实现视口约束，不再叠加 `v-clamp-viewport`；该指令只用于菜单、气泡、下拉等非整屏浮层
- 气泡卡片 `HoverPopover.vue` 的 `placement` 支持 `top|bottom|left|right` 与 `-start|-center|-end` 组合，空间不足时自动翻转到对侧；需要「不得覆盖指定区域」时传 `boundary` 选择器（如 `boundary=".chat-rail"`）：卡片固定在边界外侧 `offset`（默认 8px）处，空间不足时收缩自身宽度，绝不翻转回边界内侧。工作区气泡卡片必须位于会话栏宽度之外，禁止盖住工作区内容
- 文字提示类浮层必须使用主题化 `HoverPopover`：背景取 `--surface`、文字取 `--text-secondary`，随明暗与配色主题变化，不得使用固定深色底；设置页导航是唯一例外——左侧菜单项与左上导航按钮的名称提示使用原生 `title`（系统提示框不受主题控制，属有意选择），不得再为其包裹浮层
- 层级约定：页面内浮层 1000，下拉 / 气泡 / 弹层 1200，右键菜单 2000（子菜单 2001），模态遮罩与消息弹窗 9999，Toast 10000；新增浮层沿用既有层级，不任意放大
- 浮层改动必须在隔离实例中验证宽窗 / 窄窗、明暗主题、贴窗口四边等场景（见 [testing.md](./testing.md)）

## 通用组件复用与尺寸

- 两个及以上页面出现相同或近似的结构、交互或视觉（列表行、卡片、工具条、表单行、选择器、空态、步骤向导、弹窗等），必须抽成通用组件，页面只传数据与事件；禁止复制模板与样式。已有通用组件优先扩展，不为同一效果再写一套
- **现有组件不满足需求时，必须考虑并优先实现更通用的解决方案**：先评估为该组件补充可选 props / slots / 事件（新增能力必须有默认值，现有调用行为与渲染保持不变），在隔离实例中验证可行后再落地；通用性的判断标准是其他页面无需页面专属参数即可直接复用。禁止为该页面写一次性变体、复制一份组件、在页面覆盖基础样式或加页面专属特判。只有当通用化会破坏既有语义、显著增加维护成本或引入不可控耦合时，才允许新增独立组件，并在提交说明中写明取舍理由
- 组件放置：跨页面复用按四层放入 `components/base|layout|business|electron`，设置页面板在 `views/settings/components/`，仅数据库页用 `views/database/components/`；通用组件不得依赖页面作用域样式
- 所有通用组件统一通过 `size` prop 支持五档：`xl` 特大 / `lg` 大 / `md` 中（默认）/ `sm` 小 / `xs` 特小；根节点输出对应 `is-xl` / `is-lg` / `is-md` / `is-sm` / `is-xs` 修饰类，未传 `size` 时保持 `md`，向后兼容
- 档位只影响高度、字号、内边距与图标大小，不改变结构、配色与交互；尺寸取自 token，禁止组件内硬编码：

| 档位 | `size` | 控件高度                   | 字号               | 图标 |
| ---- | ------ | -------------------------- | ------------------ | ---- |
| 特大 | `xl`   | 40px `--control-height-xl` | `--font-size-base` | 20   |
| 大   | `lg`   | 36px `--control-height-lg` | `--font-size-base` | 20   |
| 中   | `md`   | 32px `--control-height`    | `--font-size-sm`   | 16   |
| 小   | `sm`   | 28px `--control-height-sm` | `--font-size-sm`   | 16   |
| 特小 | `xs`   | 24px `--control-height-xs` | `--font-size-xs`   | 14   |

- 同一工具条或表单区域使用同一档位；紧凑场景选 `sm`/`xs`，不得在页面里覆盖通用组件的 padding、高度、字号来「凑效果」
- 五档共享同一套焦点态、禁用态、主题与可访问性行为（`:focus-visible`、`title` / `aria-label`），不得只为某一档另写交互
- 表单控件必须在渲染层收敛到通用组件，不得直接写原生控件：文本输入 / 多行文本 / 下拉 / 复选框 / 开关 / 颜色 / 范围 / 文件选择 / 日期时间分别使用 `AppInput` / `AppTextarea` / `AppSelect` / `AppCheckbox` / `AppSwitch` / `AppColorPicker` / `AppRangeSlider` / `AppFilePicker` / `AppDateTimePicker`，单选组用 `RadioOption`；`<button>` 使用共享按钮类时一律改用 `AppButton`。`tests/sharedControls.spec.ts` 扫全量 `.vue` 模板做静态守卫（唯一允许直接渲染原生控件的是数据库单元格编辑器 `TypedCellInput`，因其依赖原生焦点与提交行为）
- `AppButton` 能力：`variant`（`primary | secondary | ghost | warning | danger`，默认 secondary）、`size` 五档（默认 `md`）、`icon`（渲染 `.btn-icon`，配 `variant="danger"` 输出 `.btn-icon-danger`）、`type`（空字符串不渲染 `type` 属性）；根节点输出 `btn btn-<variant>` + `btn-<size>`（`icon` 时输出 `btn-icon`），布局类、`@click`、`:disabled`、`title`、`aria-*` 通过 class / attrs 透传；组件 ref 暴露 `focus` / `blur` / `el`，菜单复位焦点等场景直接用 `ref.value?.focus()`；页面只追加布局类，不再手写 `btn` 组合类
- `AppInput` 可选能力：`prefixIcon` / `suffixIcon` 与 `prefix` / `suffix` 插槽（前后缀预留宽度按实测写入 CSS 变量，文字或按钮插槽不会压住输入内容）、`clearable`（清除按钮带「清除」标题与 `aria-label`，点击后回焦）、`mono`、`align`（`left|center|right`）、`plain`（不叠加 `.input-field`，由页面提供外壳 chrome）、`fieldClass`（外壳布局类）。`class` / `id` 等属性透传到内部 `<input>`，外壳类必须走 `fieldClass`；支持 `v-model` 修饰符 `trim` / `number` / `lazy`，IME 组合输入期间不派发中间值
- `AppTextarea` 可选能力：`invalid`、`mono`、`plain`、`autoGrow`（`field-sizing: content`，随内容增高并禁用纵向拖拽）；`class` 等属性透传到内部 `<textarea>`（`inheritAttrs: false` + `v-bind="$attrs"`），DOM 访问用组件暴露的 `el`
- `AppCheckbox` 能力：`modelValue` 支持 Boolean 与 Array（`value` 定位数组项），`indeterminate` 半选；`AppSwitch` 能力：Boolean `modelValue`，`class="switch"` 由组件内置，`disabled` 等属性透传；派生状态开关用 `:model-value` + `@update:model-value`
- `AppSelect` 可选能力：`options` 支持字符串或 `{ value, label, description | hint, icon, tone, color, disabled }`；`description` / `hint` 渲染为选项副说明，`icon` 同时显示在触发器与选项前，`tone`（`danger|warning|success|accent|muted`）或 `color` 决定文字颜色；禁用项不可选中、键盘导航跳过，打开时高亮落到首个可用项并把当前项滚入可视区；`searchable` 支持 `true | false | 'auto'`（默认 `auto`，选项 ≥ 8 时开启搜索），搜索匹配标题、副说明与值；面板 Teleport 到 `body`（z-index 1200），空间不足自动上下翻转并限制在视口内，外部滚动仅在触发器实际移位时关闭；`block` 让控件占满父宽；支持方向键 / Enter / Space / Esc 与空态提示；模型选择用 `SettingModelPicker`
- `AppDateTimePicker` 能力：`mode` 支持 `date | time | datetime`，输出分别为 `YYYY-MM-DD` / `HH:mm`（秒精度为 `HH:mm:ss`）/ `YYYY-MM-DDTHH:mm`（秒精度为 `YYYY-MM-DDTHH:mm:ss`）；五档 `size`、`min`/`max` 日期边界、`minuteStep` 分钟步长、`seconds` / `secondStep` 秒精度、`clearable`、`disabled`、`invalid`；浮层 Teleport 到 body，支持月份切换、今天/现在、清除、确定与 Esc/点外关闭，不打开系统原生选择器。字号沿用 `--font-size-dense/sm/xs` token，`size` 只影响触发器高度与图标
- `AppColorPicker` 能力：`modelValue` 为十六进制颜色，`size` 五档（默认 `md`，触发器尺寸取 `--control-height*`）；点击打开 Teleport 到 `body` 的取色浮层（24 色预设 + HEX 输入 + 取消 / 确定），浮层按触发器位置自动上下翻转并夹在视口内，不使用系统取色弹窗；Esc、点外与滚动关闭，`class` 等属性透传到触发器
- 现存通用组件（`AppIcon`、`AppButton`、`AppInput`、`AppTextarea`、`AppSelect`、`AppCheckbox`、`AppSwitch`、`AppColorPicker`、`AppRangeSlider`、`AppFilePicker`、`AppDateTimePicker`、`RadioOption`、`MessageDialog`、`SettingModelPicker`、`HoverPopover` 等）在被修改或复用时补齐 `size`；规范生效后新增的通用组件必须一次实现五档
- 通用化能力落地时同步更新本节与组件目录文档，并补 props 默认值、修饰类输出与关键交互（清除、禁用项跳过、键盘选择）的测试；复用与尺寸改动必须在隔离实例中按五档 × 明暗主题截图验收（见 [testing.md](./testing.md)）

## 间距与高度基线

页面不得逐页发明间距与控件高度，以下数值为全应用基线（超出范围用 token，不写裸数值）：

- **页面纵向节奏**：`page-body` 内直接子块（面板、网格、工具条区）间距 12px。用容器 `gap: 12px` 或 `.panel + .panel` 的 12px 外边距二者之一实现；**多面板网格 / 横排容器一律用 `gap` 排布，并必须写 `.xxx-grid > .panel { margin-top: 0 }` 抵消 `.panel + .panel`**——否则同排第二块面板整体下移 12px，与首块顶边不齐、高度差 12px
- **面板内部**：堆叠区（表单、工具条组）`gap: 12px`；卡片/列表行之间 `gap: 8px`；双列字段网格 `gap: 12px`（行列同值）；字段标签与控件间距 6px（字段组 `gap: 6px`）
- **字段行**：标签统一 `.field-label`，直接放在字段组首行；字段组为 `flex column`，组内只有标签 + 控件，禁止在字段组内再套一次带 margin 的包装
- **控件高度**：只用五档 token（40/36/32/28/24）。同一水平带（工具条、动作行、卡片头、列表行）内所有控件等高；页面工具栏与卡片/列表行内操作取 `sm`，面板表单动作行取 `md`（与同区输入一致）。禁止 26px 等硬编码高度，禁止用「chip 26 + 按钮 32」混排
- **选择型 chip / tab**：默认态 `--surface` + `--border-color`、选中态实心 `--accent-color` + `--btn-primary-text`、圆角 `--radius-sm`、高度 `--control-height-sm`、`--font-size-xs`，并同步 `aria-pressed` 与 `:focus-visible` outline。禁止用「浅底 + 强调色文字」充当选中态，禁止外观与 `Cron.vue` 的切换按钮不一致
- **状态与提示块**：行内错误 / 提示 `padding: 8px 10px`、`--radius-sm`；带操作的提示卡 `10px 12px` + `--radius-md`。整页错误条与行内错误条同一套 token（error 8% 底、25% 边框），不得一个用 12px 内边距、另一个用 10px
- **文本域高度**：由内容类型定 min-height（填充型 320–340、常规 200–220、紧凑 70–80），不在页面写死 `height`，也不在页面覆盖通用组件的 padding / 字号
- 行内小按钮与同排按钮同档：复制按钮、图标按钮与相邻按钮取同一 `size`，不得 28 + 24 混排

## 应用内快捷键

- 不注册全局（系统级）快捷键（项目政策）。应用内快捷键在 设置 → 快捷键 录制：`shortcuts.settings`（默认 `CmdOrCtrl+,`），以及 `src/shared/shortcutActions.ts` 的动作键——`chat_send`（默认 `Enter`）、`database_run`（默认 `CmdOrCtrl+Enter`）、`global_search`（默认 `CmdOrCtrl+K`，在 `App.vue` 由 `matchesAccelerator` 匹配）
- `ALL_SHORTCUT_KEYS` 同时汇总 `navTools.ts` 的逐工具导航快捷键；新增动作键必须同时补录制项、默认值与匹配逻辑
- 聊天页 Esc 在无菜单/弹窗打开时停止当前运行

## 通用化与验收清单

- 新增/修改通用组件：五档 `size` + token 尺寸 + 焦点/禁用/主题一致 + props 默认值测试 + 隔离实例五档 × 明暗截图
- 新增浮层：`v-clamp-viewport`（或内置定位）+ 视口四边验证 + 既有 z-index
- 新增颜色/字号值：先查 token，确无再用并同步 tokens.css（颜色还需 5 风格 × light/dark）
- 设置面板：结构走 `setting-section/row`，样式进 `settings.css`，深链走 `?tab=`
