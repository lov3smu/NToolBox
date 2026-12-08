# NToolBox 项目开发规范

本规范约束 NToolBox 的日常开发。架构速览与命令清单见 [AGENTS.md](./AGENTS.md)，两者冲突时以本规范为准。

## 1. 技术栈

### 1.1 目录结构标准（electron-vite）

固定入口与分层如下，新增目录必须先证明现有分层无法承载，并同步更新本节与 `tests/projectStructure.spec.ts`：

```text
src/
├── main/                 # 主进程：index.ts、ipc/、services/、skills/、ui/、utils/、windows/
├── preload/              # 预加载：index.ts
├── renderer/             # 渲染进程：index.html、splash.html、src/{api,ipc,stores,constants,components/{base,layout,business,electron},composables,router/{routes,guards},types,styles,utils,views/<domain>/index.vue}
└── shared/               # 跨进程契约：constants/app.ts、ipc.ts、各类 normalize*、locales/
resources/                # 应用图标、JDBC 桥接产物与 Java 源码
scripts/                  # 构建 / e2e 脚本，全部 .ts
bin/                      # 发布用 CLI 入口，保留 .mjs
out/                      # electron-vite 构建产物（忽略）
release/                  # electron-builder 产物（忽略）
src/**/*.spec.ts          # 模块测试与被测源码同目录
tests/                    # 跨模块集成测试与 fixtures
```

强制规则：

- `src/` 下只允许 `main / preload / renderer / shared` 四个运行域；禁止新增第五个顶层运行域。
- 主进程入口固定 `src/main/index.ts`，预加载固定 `src/preload/index.ts`，渲染入口固定 `src/renderer/index.html` + `src/renderer/src/main.ts`。
- 依赖方向单向：`renderer -> shared`、`main/preload -> shared`；渲染层禁止导入 `src/main` / `src/preload`，`shared` 禁止导入 `electron` / `main` / `renderer`。
- 渲染层组件按 `base / layout / business / electron` 分层；每个路由页面固定 `views/<domain>/index.vue`，跨页面通用能力放 `composables/` 或 `api/`。
- 源码、测试、脚本、配置文件全部使用 `.ts`；仅 `bin/*.mjs`（发布 CLI）保留 `.mjs`，`src/main/skills/**/handler.ts` 在构建时转译为 `out/skills/**/handler.js`。
- 运行资源统一放 `resources/`；`out/renderer/assets/` 只是构建输出，不作为源码目录。
- 别名固定：`@/` → `src/renderer/src`，`@shared/` → `src/shared`，`@resources/` → `resources`；禁止新增未登记的全局别名。
- 结构由 `tests/projectStructure.spec.ts` 静态守卫；CI 依次执行 `typecheck`、`lint:check`、`test`。

### 1.2 技术栈

- Electron + Vue 3 + electron-vite + **TypeScript**（renderer / shared / preload / main / tests / scripts 已全量 TS；`src/main/skills/**/handler.ts` 在构建时转译为 `out/skills/**/handler.js`；`bin/*.mjs` 为发布用 CLI 入口保留 `.mjs`；`npm run typecheck` 必须通过，禁止新增 `@ts-nocheck`）
- 样式：全局层纯 CSS + CSS 变量；工具层 SCSS（`_variables.scss` / `_mixins.scss`）；业务组件 `<style scoped lang="scss">`；base / layout 组件 CSS Modules（`.module.scss`）；构建期使用 Sass
- 测试：vitest（node 环境；模块测试 `src/**/*.spec.ts`，集成测试 `tests/`）
- 包管理：npm；不引入 pnpm/yarn workspace

## 2. 代码风格

### 2.1 格式化（Prettier）

配置见 `.prettierrc`，作用于 `src/**/*.{js,vue,ts,json,css,scss,html}`、`tests/**/*.ts`、`scripts/**/*.ts` 与根级 `*.ts`：

- 单引号、无分号、2 空格缩进、无尾逗号、行宽 120
- Vue SFC 的 `<script>` / `<style>` 内容不做额外缩进（`vueIndentScriptAndStyle: false`）
- 格式化由 `npm run format` 写入、`npm run format:check` 校验；不要手写与 Prettier 冲突的换行

### 2.2 静态检查（ESLint flat config）

配置见 `eslint.config.ts`（TypeScript，经 jiti 加载），由 `@eslint/js` recommended、`eslint-plugin-vue` flat/recommended 与 `eslint-config-prettier` 组合：

- 检查范围为 `src`、`tests`、`scripts` 下的 `.ts` 与 `.vue` 文件；`bin/*.mjs` 为发布入口，由 `node --check` 与运行时验证兜底
- 基线规则均为 warn（不阻断构建，但新增代码不得留存量）：`no-unused-vars`、`prefer-const`、`no-var`、`eqeqeq`（`== null` 例外）、`no-multiple-empty-lines`（最多 1 行空行）
- 项目豁免：允许单词组件名、允许 `v-html`（内容必须自行净化）、不强制 prop 默认值、允许保留组件名
- 全局变量白名单仅含 browser / Node / Electron 常用项；使用新的全局对象前先登记，不依赖隐式全局
- 提交前必须通过：`npm run lint:check`、`npm run format:check`、`npm run typecheck`、`npm run test`

### 2.3 模块与导入

- 主进程为 ESM；`electron.vite.config.ts` 同为 ESM，改动时不得混用 `import` / `require`
- 主进程引用共享契约用相对路径（`../../shared/xxx`，不带 `.js` 后缀）；渲染层用别名 `@/`（`src/renderer/src`）、`@shared`（`src/shared`）与 `@resources`（`resources`），不写深层相对路径
- 渲染层禁止导入 `node:*` 模块；路径拼接用 `utils/path.ts` 的 `joinPath`
- 组合式函数放 `composables/`，经 `composables/index.ts` 汇总导出（`useConfig`、`useToast` 等），页面按 barrel 导入
- 跨进程共享的枚举、默认值、`normalizeXxx` 只放 `src/shared/`（见 §3），禁止主进程与渲染层各维护一份
- 渲染层配置异步加载：`useConfig` 初始值为 `null`，加载完成前所有嵌套读取必须用可选链（如 `config.value?.app?.recent_tools_limit`）并给出默认值；禁止直接解引用 `config.value.app / .database / .ai`——首屏渲染异常会中断路由过渡链，导致整窗空白
- 界面文案一律经 `t()` 获取（键为中文原文，见 §8），组件模板与脚本中不散落硬编码可见文案

### 2.4 注释与日志

- 默认不写注释；仅在「为什么」不显然时写一行（隐藏约束、时序依赖、平台差异、旧配置兼容）
- 不写解释「代码在做什么」的注释，也不写关联当前任务或提交的注释
- 禁止遗留 `console.log` 调试日志；主进程日志统一走 `electron-log`（`src/main/utils/logger.ts`），需用户感知的结果用 Toast / 通知
- ESLint 未启用 `no-console`（构建脚本允许输出），业务代码仍受上述约束

### 2.5 实现边界

- 不做超出任务范围的重构；不为假设的未来需求添加抽象、兼容垫片或开关
- 优先修改现有文件，不因小改动新增模块；同一逻辑出现第三次之前不急于抽象
- 新增第三方依赖需先说明理由并征得同意（见 §5）

### 2.6 大文件拆分约定

- 目标：`src/` 下代码文件（不含 `src/shared/locales/en-US/` 语言字典与测试）保持在 1000 行以内；模板占比极高的 SFC（如 Chat.vue，模板 1000+ 行）允许例外，但脚本必须抽净、模板逐字节不动
- 零行为变化：拆分只移动代码不改逻辑；模板与 CSS 拆分前后 sha256 必须一致；迁移后核对模板绑定集合零缺失、导出/返回对象键名与顺序不变
- Vue SFC：保留模板 + `defineProps/defineEmits` + 解构；逻辑迁入同名目录 `useXxx.ts` 组合式与纯函数模块（`views/chat/composables/`、`components/business/sql-editor/`、`views/database/query/`）；scoped 样式外链为 `<style scoped lang="scss" src="./<dir>/styles/x.scss">`，base / layout 组件改用同名 `.module.scss` + `$style` 绑定；无 scoped 块就不要新建
- CSS 聚合器：聚合文件只含 `@import`；子文件按顶层注释边界切分，`@scope (…)` 在每块内各自重新包裹，顶层 `@keyframes` 与页宽规则留在聚合器
- 巨型 JS 状态工厂：拆为域工厂 `createXxxState(deps)` 返回绑定对象、根文件解构；后声明的绑定用延迟 thunk 传入（规避 TDZ），跨域可变运行态用 `io` 对象注入（`views/settings/state/`、database `useTabs/`、`useTableOps/`）
- 主进程超大服务：原文件变 1–20 行 re-export 门面 + 同名目录子模块（`agent/memory/`、`extensions/skills/`、`extensions/mcp/`、`skills/builtin/file-ops/`）；`foo.ts` 与 `foo/` 可共存，Node/Vite 文件解析优先于目录，importers 无需改动；依赖方向单向、禁止循环
- 拆分后必须通过 eslint、prettier、相关 vitest 套件与 `npx electron-vite build`（构建能捕获测试覆盖不到的渲染层导入错误）；收尾跑全量 `npm test`、`lint:check`、`format:check` 与隔离 UI 验证（见 §15）

## 3. 命名规范

| 对象        | 规则                            | 示例                                           |
| ----------- | ------------------------------- | ---------------------------------------------- |
| 组件文件    | PascalCase.vue                  | `ImageHostSettingsPanel.vue`                   |
| 组合式函数  | useXxx.ts（经 barrel 导出）     | `useConnectionActions.ts`                      |
| 共享契约    | src/shared/小驼峰.js            | `aiBehavior.ts`、`pluginBundle.ts`             |
| 共享常量    | SCREAMING_SNAKE                 | `IMAGE_HOST_PROVIDERS`、`AUTO_SAVE_KINDS`      |
| 归一化函数  | normalizeXxx                    | `normalizeImageHostSettings`                   |
| IPC 通道    | 小写冒号域分隔                  | `db:query`（见 `shared/ipc.ts`）               |
| i18n 文案键 | 中文原文整句（占位符 `{name}`） | `t('备份完成')`、`t('{name} 已备份到 {file}')` |
| CSS 类      | 全局类 kebab-case；CSS Module camelCase | `.ihs-field`、`.setting-row` / `styles.titleBar` |
| 设计 token  | `--域-名称`                     | `--accent-color`、`--surface-muted`            |
| 测试文件    | 被测域名.spec.ts                | `ipcContract.spec.ts`、`config.spec.ts`        |

- 跨进程共用的枚举、选项、默认值与 `normalizeXxx` 纯函数一律放 `src/shared/`，由配置归一化与渲染层共同引用，禁止在主进程/渲染层各维护一份。
- 同一个共享模块的常量与归一化函数同文件导出（如 `shared/notifications.ts` 提供 `NOTIFICATION_ITEMS` + `normalizeNotificationConfig`），不拆两份清单。
- 常量分层：跨进程应用常量统一放 `src/shared/constants/app.ts`（应用标识、更新间隔、配置枚举/范围）；渲染层 UI 尺寸与图标常量统一放 `src/renderer/src/constants/`；领域常量与 `normalizeXxx` 保持在领域模块，不搬进全局清单。

## 4. Git 规范

- 提交信息：`type(scope): 中文描述`，type 取 `feat / fix / docs / style / refactor / test / chore`
- **未经明确要求不创建 commit**；不使用 `--no-verify` 跳过钩子
- 不 force push 主干分支；合并冲突必须手动解决，禁止丢弃他人改动

## 5. 依赖管理

- **禁止随意新增第三方依赖**；确需引入时先说明理由并征得同意
- 主进程新外部模块必须同步加入 `electron.vite.config.ts` → `main.build.rollupOptions.external`
- 优先使用现有依赖能力（如 mysql2、electron 内置模块）解决问题

## 6. 跨平台要求

所有代码必须同时支持 Windows / Linux / macOS：

- 路径：主进程用 `path.join / path.resolve / path.sep`；渲染层用 `src/renderer/src/utils/path.ts` 的 `joinPath`，禁止手拼分隔符
- 开发模式判定用 `process.env.ELECTRON_RENDERER_URL`，不用 `!app.isPackaged`
- Shell 命令按 `process.platform` 分支；Windows 专属命令（`cmd /c`、powershell）必须有 POSIX 等价实现
- 渲染层传入的路径必须先过 `isPathWithinBase`（`src/main/utils/sanitize.ts`）
- 平台受限 API（如 `app.setLoginItemSettings`）必须加平台守卫并注释降级行为
- 图标经 `getAssetsDir()/getIconPath()/getWindowIcon()` 解析，不硬编码路径

## 7. UI 设计规范

整体风格：紧凑、克制、主题化的桌面工具界面。信息优先、装饰最小；配置项统一为「标签 + 副说明 + 右侧控件」横向行；同类场景复用设计系统，不引入一次性样式。

### 7.1 样式分层与设计 token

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

### 7.1.1 设计 token（`src/renderer/src/styles/global/tokens.css`）

- 字号（均乘 `--font-scale`）：`--font-size-xl` 24 / `lg` 18 / `md` 16 / `base` 14 / `dense` 13 / `sm` 12 / `xs` 11；等宽字体统一 `--font-mono`
- 图标：`--icon-size-*`（48/32/24/20/16/14）；通用线性图标用 `components/base/AppIcon.vue`（`icons/index.ts` 命名图标集，默认 `stroke-width: 2`、圆角端点），禁止再复制内联 SVG；工具入口图标仍取 `navTools.icon`
- 控件高度：`--control-height` 32px、`-xl` 40px、`-lg` 36px、`-sm` 28px、`-xs` 24px
- 圆角：`--radius-xs` 4 / `sm` 6 / `md` 8 / `lg` 12 / `pill` 999；阴影 `--shadow-sm/md/lg/glow`；动效 `--motion-*`；加载 `--spinner-*`
- 强调色 `--accent-color`（品牌紫）仅用于焦点、选中、主按钮与小面积强调；success / warning / error 仅表达对应语义
- 禁止页面内硬编码字号、圆角、颜色、阴影；禁止硬编码浅色，颜色必须走主题变量，保证暗色主题可用
- 允许的局部颜色例外（须以自包含调色板 / 数据映射形式提供，不随主题切换）：Markdown 预览排版调色板（`--md-*`）、代码编辑器的明暗语法主题映射、服务商与工具品牌标识、图表与用量可视化、装饰性插图、主题/外观预览色板、导出物固色（独立 HTML、微信排版等离线产物）、可配置数据调色板（工作区分组色、连接标记色等）；新增例外须说明理由
- 动画必须尊重 `prefers-reduced-motion: reduce`

### 7.2 字号层级

| 层级     | 规格                                                                        |
| -------- | --------------------------------------------------------------------------- |
| 页面标题 | 工具页 h1 `--font-size-lg` / 600；设置页 h2 `--font-size-md` / 600–650      |
| 分组标题 | `--font-size-base` / 600                                                    |
| 行标签   | `--font-size-dense` / 500 / 主文字色                                        |
| 描述文字 | `--font-size-sm` / 400 / `--text-tertiary` / 行高 1.5                       |
| 辅助标签 | `--font-size-xs` / 400 / `--text-tertiary`（标签、副标题、等宽标识）        |
| 字段标签 | `--font-size-xs` / 600 / `--text-tertiary`（表单字段行统一 `.field-label`） |

描述文字直接展示在标签下方，**不用问号图标折叠**。

### 7.3 页面壳层与布局

- 主窗口 = 自绘标题栏（`AppTitleBar` + `WindowControls`）+ 注册表驱动的左侧导航（`AppShell`）+ 内容区；工具页统一使用 `components/layout/PageLayout/PageLayout.vue`
- `PageLayout`：页头（图标 + 标题 + 副标题，右侧 `header-extra`）+ 可选工具栏（`actions` 插槽）+ 可滚动内容区；≤900px 左右内边距收紧
- 设置页（`views/settings/index.vue`）：左侧菜单（返回应用 + 搜索框 + 分组标签）+ 内容区；页头（标题 + 一句说明）与标签内容固定按「标准」宽度展示（`max-width: 1120px` 居中收敛），不随外观设置中的内容宽度（宽 / 标准）变化
- 设置页左侧搜索按标签名 / `keywords`（`src/shared/settingsTabs.ts`）/ id 过滤，无匹配显示「没有匹配的设置项」；命令面板的设置项与外部深链统一用 `?tab=<id>`，`Settings` 监听 `route.query.tab` 切页前先冲刷自动保存（`database-editor` / `database` / `scripttype` / `mcp` 等旧别名仍可解析）
- 设置标签顺序按功能分组：通用/外观/快捷键 → 模型/AI 助手/网络 → 数据库客户端/SQL 脚本生成/图床配置 → 扩展管理/关于；新增标签按语义插入对应分组，不追加到末尾
- 页面根容器负责 `min-width: 0` 与滚动，不得用 `overflow-x: hidden` 掩盖真实的横向溢出；标准滚动容器（`page-content` / `nav-scroll` / `settings-content`）可同时锁定横向滚动，用于抑制滚动链与横向回弹，不视为掩盖溢出
- 页面内容（面板）顶部紧贴页头 / 工具栏，左右铺满内容区，不再保留页面级内边距：`page-body` 统一 `padding: 0 0 20px`；工作台页面交由自身布局铺满（`PageLayout` 内容区无内边距，数据库 `.main-content` 无边距，文件管理 `.file-explorer.page .fx-body` 仅保留底部留白）；Dashboard / Markdown / 公众号排版 / 扩展市场 / 知识库 / 设置内容区同规则。面板内部留白负责可读性，页面级只保留底部 16–20px 留白；不得再引入 `content-inset` 之类的页面级左右 / 顶部边距
- 设置页左侧菜单项悬停与主界面侧栏 `.nav-item` 完全一致（`--shell-hover-bg` 背景 + `--shell-text-strong` 文字，未选中项不得改用强调色调）；选中项维持 `--shell-active-bg`；无论展开还是折叠为图标模式，菜单项（含「返回应用」）与左上角导航按钮（展开/收起、后退、前进）的名称提示统一用原生 `title`（展开态同样生效，不接入自定义浮层）
- 侧栏导航项处于选中态（`--shell-active-bg` 实底）时，行内图钉按钮改用 `--shell-active-text` 着色，不得继续用 `--accent-color`，否则图钉与选中背景同色不可见

### 7.4 通用控件

- 开关一律用 `AppSwitch`（基于全局 `.switch` 主题，36×20 轨道 + 滑块）；多选 / 勾选场景使用 `AppCheckbox`（基于 `styles/global/controls.css` 全局复选框主题），禁止自定义外观或退回 `accent-color`
- 复选框内置未选 / 选中 / 半选（`indeterminate`）/ 聚焦 / 禁用状态，整表或分组全选可用半选表达，不得另造选中图标或伪元素勾选
- 单选场景一律用 `components/base/RadioOption.vue`（`v-model` + `value`，变体 `default | block | pill`），主题样式来自 `styles/global/controls.css` 全局 `input[type='radio']`；禁止直接写裸 `input[type='radio']` 或 `accent-color`
- 按钮一律用 `AppButton`（`variant` 取 `primary/secondary/ghost/warning/danger`，默认 secondary；`size` 五档；`icon` 渲染 `.btn-icon`），同区域高度一致，主操作每屏至多一个；渲染层不得再写 `<button class="btn …">`（见 §7.14）
- 输入框统一用 `AppInput`（单行）/ `AppTextarea`（多行）：内置 `.input-field` / `.app-textarea` 基础样式与五档尺寸，可选前后缀、清除、等宽、对齐等能力（见 §7.14）；页面不得裸写基础输入样式或在页面覆盖高度 / 边框 / 焦点环，也不得直接写原生 `<input>` / `<textarea>`（唯一例外：数据库单元格编辑器 `TypedCellInput`）；密码类输入配「显示 / 隐藏」按钮
- 下拉一律用 `AppSelect`（选项说明、禁用项、键盘操作，见 §7.14），工具条等紧凑场景传 `size="sm"`，整行占满时传 `block`；渲染层不得再写原生 `<select>`（唯一例外：`TypedCellInput`）；设置页与业务页共用同一实现，模型选择另用 `SettingModelPicker`
- 颜色、范围滑块、文件选择、日期/时间分别用 `AppColorPicker` / `AppRangeSlider` / `AppFilePicker` / `AppDateTimePicker`，不得在页面直接写对应原生输入
- 边框规则：卡片外框实线 `1px solid var(--border-color)`，卡片内部分隔线（分组头底部、行与行之间）用 `1px dashed var(--border-color)`
- 交互元素必须有 `:focus-visible` 焦点样式；纯图标按钮必须带 `title` / `aria-label`
- 通用控件的尺寸统一走 §7.14 的 `size` 五档（`xl/lg/md/sm/xs`），页面不得再写局部高度 / 字号覆盖
- 控件能力不足以满足需求时，必须按 §7.14 的通用化要求处理：优先为控件补充可选能力（props / slots / 事件）实现，禁止在页面里复制控件、覆盖基础样式或写一次性特判

### 7.5 设置页设计系统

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

### 7.6 服务商卡片

模型页与图床配置共用同一卡片模式：

- 可折叠卡片：头部 = 名称 + 等宽标识 + 状态标签（已配置/未配置、当前/默认、自定义、未保存）+ 文档链接 + 「编辑 / 收起」；展开动画用 `grid-template-rows: 0fr → 1fr`
- 展开体 = 服务商说明 + 横向字段行（密钥、地址、仓库等）+ 校验提示（如「还需要填写：…」）+ 连通性测试结果
- 卡片底部操作：左侧放测试等次要操作，右侧 `还原`（secondary）与 `保存`（primary）；破坏性操作（移除服务商）置最左并使用 `btn-danger`
- 无未保存改动时禁用还原/保存；保存只写入当前卡片，不连带其他卡片的未保存内容
- 新增服务商配置必须复用该卡片结构，不另起一套表单样式

### 7.7 设置项保存与校验

- 设置页默认自动保存：开关、下拉选择后自动保存（约 400ms 防抖）；文本输入在失焦时保存；切换标签、关闭设置页、组件卸载前强制冲刷
- 按标签分组保存，并以状态快照去重；输入过程中不写盘，避免频繁触发配置副作用
- 每组保存前校验（如温度区间、代理地址格式、脚本重名等）：非法值阻止该组保存，强制冲刷时以 Toast 提示
- 服务商、图床等卡片保留显式「保存 / 还原」，卡片内编辑不随设置页自动保存
- 自动保存成功默认静默；卡片保存与失败场景必须有可见反馈

### 7.8 下拉与选择控件

- 设置页禁止使用原生 `<select>`、`datalist`（系统弹层无法主题化，长列表卡顿）
- 单选下拉统一用 `components/base/AppSelect.vue`（选项支持标题 + 副说明、图标与色调，当前项打勾，支持键盘方向键 / Enter / Esc；选项达到 8 项自动开启搜索，也可用 `searchable` 强制开关）
- 模型选择用 `components/business/SettingModelPicker/SettingModelPicker.vue`（`provider:model`，输入即过滤、允许自由文本、无匹配时提示）
- 弹层统一 Teleport 到 `body`、`position: fixed`、z-index 1200，宽度跟随触发器，空间不足自动向上翻转；Esc / 点击外部 / 弹层滚动均关闭；弹层内容超出可用空间时内部滚动，不得超出窗口（见 §7.13）

### 7.9 主题与字体缩放

- 配置键：`appearance.theme`（system/light/dark）、`appearance.theme_style`（sapphire/forest/mint/bee/parchment）、`appearance.font_size`（small~xlarge），经 `src/renderer/src/utils/theme.ts` 应用到 `<html>` 的 `data-theme` / `data-theme-style` / `data-font-size` 与 `--font-scale`
- 切换字体大小时临时设置 `data-font-size-changing` 以关闭过渡，不得移除该保护
- 新增影响窗口外观的配置必须调用 `refreshWindowTheme()`

### 7.10 反馈、空态与弹窗

- Toast 全局唯一实现（`components/base/Toast.vue`，success/error/warning/info/loading），文案短、单一职责
- 空态与加载态居中展示；空态应给出下一步入口（按钮或跳转设置）
- 确认与消息弹窗统一用 `components/base/MessageDialog.vue`，禁止 `window.confirm / alert / prompt`；关于、更新、插件安装等弹窗沿用设计系统
- 首次启动引导用 `components/business/OnboardingDialog.vue`（每台设备一次，Esc / 「跳过引导」即关闭）：卡片直达模型、数据库客户端、扩展管理与全局搜索，任一动作都写入 `app.onboarding_done`，此后不再弹出
- 危险操作使用 `btn-danger` 并在文案中说明后果
- 含表单输入或编辑项（新建、编辑、配置、参数录入、提示词等）的弹窗，不得因点击遮罩、失焦、滚动而自动关闭；必须由用户显式关闭（关闭 / 取消 / 保存按钮或 Esc）。只读查看、搜索 / 命令面板等无编辑内容的弹窗才允许点外关闭
- 使用 `v-modal-shell` 的输入型弹窗必须传 `{ onClose, closeOnOutside: false }`（指令默认点外关闭）；非指令弹窗不得在遮罩上绑定 `@click.self` 关闭
- 输入型弹窗必须提供显式关闭入口（关闭 / 取消按钮），不得只依赖点外关闭或 `Esc`

### 7.11 功能页与配置分离

- 功能页只承载操作与结果，配置集中在设置页对应标签（如 图床 页面只做上传与历史，服务商配置在 设置 → 图床配置）
- 配置缺失时，功能页给出引导入口（跳转到 `/settings?tab=...`），不在功能页重复配置表单

### 7.12 动效

- 统一使用 `--motion-*` token；页面/标签切换、卡片展开、Toast 进出场保持 150–250ms
- `prefers-reduced-motion: reduce` 下关闭所有非必要过渡与动画

### 7.13 浮层、菜单与弹窗定位

- 所有浮层（下拉、菜单、右键菜单、气泡卡片、对话框）必须完整留在窗口可视区内，任何情况下不得超出窗口被裁切
- 默认在浮层根节点加全局指令 `v-clamp-viewport`（实现见 `src/renderer/src/utils/clampViewport.ts`，在 `main.ts` 注册）：以 8px 为边距，越界时用 `translate` 平移回窗口内，超出可用宽高时收缩 `max-width / max-height` 并允许内部滚动；挂载后延迟 120ms 与窗口 `resize` 时重新校正；可选参数覆盖边距，如 `v-clamp-viewport="12"`
- 校正类供方向相关样式使用：`is-clamped-x` 表示右缘越界已向左平移（数据库子菜单改为向左展开、箭头翻转），`is-clamped-y` 表示下缘越界已向上平移（子菜单改为向上展开）
- 自带定位能力的组件（`AppSelect.vue`、`SettingModelPicker.vue`、`HoverPopover.vue`）已在内部完成视口约束，不得再叠加该指令
- 模态对话框内容超高时在卡片内滚动：`max-height: calc(100vh - 32px); overflow-y: auto`，不得压缩内边距或截断内容
- 整屏模态层（overlay 铺满窗口的对话框）以卡片 `max-height` 内部滚动等价实现视口约束，不再叠加 `v-clamp-viewport`；该指令只用于菜单、气泡、下拉等非整屏浮层
- 气泡卡片 `HoverPopover.vue` 的 `placement` 支持 `top|bottom|left|right` 与 `-start|-center|-end` 组合，空间不足时自动翻转到对侧；需要「不得覆盖指定区域」时传 `boundary` 选择器（如 `boundary=".chat-rail"`）：卡片固定在边界外侧 `offset`（默认 8px）处，空间不足时收缩自身宽度，绝不翻转回边界内侧。工作区气泡卡片必须位于会话栏宽度之外，禁止盖住工作区内容
- 文字提示类浮层必须使用主题化 `HoverPopover`：背景取 `--surface`、文字取 `--text-secondary`，随明暗与配色主题变化，不得使用固定深色底；设置页导航是唯一例外——左侧菜单项与左上导航按钮的名称提示使用原生 `title`（系统提示框不受主题控制，属有意选择），不得再为其包裹浮层
- 层级约定：页面内浮层 1000，下拉 / 气泡 / 弹层 1200，右键菜单 2000（子菜单 2001），模态遮罩与消息弹窗 9999，Toast 10000；新增浮层沿用既有层级，不任意放大
- 浮层改动必须在隔离实例中验证宽窗 / 窄窗、明暗主题、贴窗口四边等场景（见 §15）

### 7.14 通用组件复用与尺寸

- 两个及以上页面出现相同或近似的结构、交互或视觉（列表行、卡片、工具条、表单行、选择器、空态、步骤向导、弹窗等），必须抽成通用组件，页面只传数据与事件；禁止复制模板与样式。已有通用组件优先扩展，不为同一效果再写一套
- **现有组件不满足需求时，必须考虑并优先实现更通用的解决方案**：先评估为该组件补充可选 props / slots / 事件（新增能力必须有默认值，现有调用行为与渲染保持不变），在隔离实例中验证可行后再落地；通用性的判断标准是其他页面无需页面专属参数即可直接复用。禁止为该页面写一次性变体、复制一份组件、在页面覆盖基础样式或加页面专属特判。只有当通用化会破坏既有语义、显著增加维护成本或引入不可控耦合时，才允许新增独立组件，并在提交说明中写明取舍理由
- 组件放置：跨页面复用按 §7.16 四层放入 `components/base|layout|business|electron`，设置页面板在 `views/settings/components/`，仅数据库页用 `views/database/components/`；通用组件不得依赖页面作用域样式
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
- `AppDateTimePicker` 能力：`mode` 支持 `date | time | datetime`，输出分别为 `YYYY-MM-DD` / `HH:mm`（秒精度为 `HH:mm:ss`）/ `YYYY-MM-DDTHH:mm`（秒精度为 `YYYY-MM-DDTHH:mm:ss`）；五档 `size`、`min`/`max` 日期边界、`minuteStep` 分钟步长、`seconds` / `secondStep` 秒精度、`clearable`、`disabled`、`invalid`；浮层 Teleport 到 body，支持月份切换、今天/现在、清除、确定与 Esc/点外关闭，不打开系统原生选择器。
- `AppColorPicker` 能力：`modelValue` 为十六进制颜色，`size` 五档（默认 `md`，触发器尺寸取 `--control-height*`）；点击打开 Teleport 到 `body` 的取色浮层（24 色预设 + HEX 输入 + 取消 / 确定），浮层按触发器位置自动上下翻转并夹在视口内，不使用系统取色弹窗；Esc、点外与滚动关闭，`class` 等属性透传到触发器
- 现存通用组件（`AppIcon`、`AppButton`、`AppInput`、`AppTextarea`、`AppSelect`、`AppCheckbox`、`AppSwitch`、`AppColorPicker`、`AppRangeSlider`、`AppFilePicker`、`AppDateTimePicker`、`RadioOption`、`MessageDialog`、`SettingModelPicker`、`HoverPopover` 等）在被修改或复用时补齐 `size`；规范生效后新增的通用组件必须一次实现五档
- 通用化能力落地时同步更新本节与 `AGENTS.md`，并补 props 默认值、修饰类输出与关键交互（清除、禁用项跳过、键盘选择）的测试；复用与尺寸改动必须在隔离实例中按五档 × 明暗主题截图验收（见 §15）

### 7.15 间距与高度基线

页面不得逐页发明间距与控件高度，以下数值为全应用基线（超出范围用 token，不写裸数值）：

- **页面纵向节奏**：`page-body` 内直接子块（面板、网格、工具条区）间距 12px。用容器 `gap: 12px` 或 `.panel + .panel` 的 12px 外边距二者之一实现；**多面板网格 / 横排容器一律用 `gap` 排布，并必须写 `.xxx-grid > .panel { margin-top: 0 }` 抵消 `.panel + .panel`**——否则同排第二块面板整体下移 12px，与首块顶边不齐、高度差 12px（Profiles / ScheduledTasks 曾因此返工）
- **面板内部**：堆叠区（表单、工具条组）`gap: 12px`；卡片/列表行之间 `gap: 8px`；双列字段网格 `gap: 12px`（行列同值）；字段标签与控件间距 6px（字段组 `gap: 6px`）
- **字段行**：标签统一 `.field-label`（§7.2），直接放在字段组首行；字段组为 `flex column`，组内只有标签 + 控件，禁止在字段组内再套一次带 margin 的包装
- **控件高度**：只用 §7.14 五档 token（40/36/32/28/24）。同一水平带（工具条、动作行、卡片头、列表行）内所有控件等高；页面工具栏与卡片/列表行内操作取 `sm`，面板表单动作行取 `md`（与同区输入一致）。禁止 26px 等硬编码高度，禁止用「chip 26 + 按钮 32」混排
- **选择型 chip / tab**：默认态 `--surface` + `--border-color`、选中态实心 `--accent-color` + `--btn-primary-text`、圆角 `--radius-sm`、高度 `--control-height-sm`、`--font-size-xs`，并同步 `aria-pressed` 与 `:focus-visible` outline。禁止用「浅底 + 强调色文字」充当选中态，禁止外观与 `Cron.vue` 的切换按钮不一致
- **状态与提示块**：行内错误 / 提示 `padding: 8px 10px`、`--radius-sm`；带操作的提示卡 `10px 12px` + `--radius-md`。整页错误条与行内错误条同一套 token（error 8% 底、25% 边框），不得一个用 12px 内边距、另一个用 10px
- **文本域高度**：由内容类型定 min-height（填充型 320–340、常规 200–220、紧凑 70–80），不在页面写死 `height`，也不在页面覆盖通用组件的 padding / 字号
- 行内小按钮与同排按钮同档：复制按钮、图标按钮与相邻按钮取同一 `size`，不得 28 + 24 混排

### 7.16 组件分层与目录组织（`components/`）

`components/` 按耦合度递进分为四层，目录即边界；只能放在同一层内的组件不得向上混合：

| 层                    | 判定标准                                                                                                     | 允许依赖                                                   | 典型组件                                                                                                              |
| --------------------- | ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `components/base/`    | 与业务、运行环境无关的 UI 原子与基础交互件；只用 Vue、i18n、设计 token 与通用工具，可原样搬到任意 Vue 项目   | 同层组件                                                   | `AppButton`、`AppInput`、`AppSelect`、`AppIcon`、`RadioOption`、`EmptyState`、`Toast`、`MessageDialog`、`HoverPopover` |
| `components/layout/`  | 纯页面骨架与分栏把手；不发起业务请求。应用壳层导航已上移 `business/AppShell`、`business/AppTitleBar`、`business/SplitPane`；`SplitPicker` 通过 props/emits 接收分栏状态，不依赖 router | `base`、`electron`                                         | `PageLayout`、`SplitHandle`、`SplitPicker`                                                   |
| `components/business/`| 带业务语义、跨页面复用的组件（聊天、数据库、Markdown、扩展、模型选择、全局搜索等）                           | `base`、`layout`、`electron`（另可依赖 `@/ipc`、`@/composables`、`@/utils`） | `SearchModal`、`InlineAiDialog`、`FileExplorer`、`SendToMenu`、`MarkdownEditor`、`business/SettingModelPicker` |
| `components/electron/`| 桌面能力边界组件：窗口控制、系统通知、自动更新等；集中封装 preload 桥、平台判断与 Web 降级                    | `base`（另可依赖 `@/ipc` 的平台标记与能力方法）             | `WindowControls`、`NotificationCenter`、`UpdateDialog`                                                                |

- **`electron/` 单独隔离的原因**：
  - 可测试性：系统能力只在这几个组件里绑定 IPC 监听与生命周期，测试可整体 mock `@/ipc`，不必在业务组件里逐个打桩
  - 安全审查入口：窗口、通知、更新等特权能力有固定清单，审查 sender 校验、参数校验与降级路径时逐项过一遍即可
  - Web / 桌面双端降级：桥不存在时由本层统一隐藏或禁用相关入口（`platform === 'web'`），不把 `if (!window.electronAPI)` 散落到业务组件
- **放置原则**：
  - 按使用方与依赖决定位置，而不是按外形：同样“长得像按钮”，只有无业务语义、无 IPC 依赖的才进 `base`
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
- **常见反模式**：

| 反模式                                                                 | 问题                                                                 | 修正                                                               |
| ---------------------------------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------ |
| 业务组件里直接调用 `window.electronAPI.*` 或监听挂载在桥上的事件        | 绕过统一封装与降级，权限面无法审查，测试需要逐处 mock                | 经 `electron/` 层组件或 `@/ipc` 调用                               |
| 把数据库页专用的 `SqlEditor`、页面私有弹窗放进公共层并导出              | 单页依赖污染公共包，CodeMirror 等重依赖被提升到首屏                  | 留在 `views/<page>/components`，必要时按路径直引                   |
| 只在一个页面用过的组件因为“看起来通用”就放进 `base/`                    | `base` 膨胀，props 里出现页面特判，层间开始反向引用                  | 先页面内验证，两个以上场景复用后再下沉                             |
| 页面里复制一份 `AppButton` / `AppInput` 并覆盖高度、内边距             | 双实现漂移，焦点态与主题失效                                         | 扩展通用组件的可选能力，用 `size` 五档表达差异                     |
| 层内组件 `import { AppIcon } from '@/components'`                      | 与公共出口循环依赖，破坏按层拆分与按路由分包                         | 直引 `@/components/base/AppIcon.vue`                               |
| 在业务组件里写 `if (window.electronAPI)` 做 Web 降级                    | 降级逻辑散落各处，桌面 / Web 行为不一致                              | 由 `electron/` 层集中判断，桥缺失时隐藏或禁用并给出替代入口         |

- **`renderer/src/ipc/`、`renderer/src/api/` 与 `main/ipc/` 的边界**：`ipc/` 是渲染进程的 IPC 调用门面——契约来自 `src/shared/ipc.ts`，`preload` 生成 `window.electronAPI`，`ipc/index.ts` 统一 try/catch、失败回退与 Web 降级；`api/` 只允许 HTTP（`api/client.ts` 统一 fetch、超时、错误码），不得调用 store/router/electronAPI；`main/ipc/` 是主进程特权实现——按域注册 handler，`isTrustedSenderFrame` 校验来源，统一返回 `{ __ipc, ok, data | error }`，实际工作委托给 `services/`。**判定标准**：需要 Node.js / 系统级权限的能力必须走 IPC（shared 契约 + main handler + `@/ipc` 包装）；纯浏览器能力在渲染层就地实现，不进 `ipc/` 或 `api/`。新增跨进程能力按 §9 三处同步。

## 8. 多语言（i18n）

- 支持 `zh-CN`（默认）与 `en-US`；语言配置键为 `appearance.language`，由 `src/main/services/config/` 经 `normalizeLocale` 归一化，非法值回落默认语言
- **键即中文原文**：渲染层 `src/renderer/src/i18n.ts` 提供 `t / getLocale / setLocale / initLocale`，主进程 `src/main/services/i18n.ts` 提供同构 `t / getLocale / setLocale`；调用形如 `t('备份完成')`，不使用语义点分键
- 英文词条按域拆分在 `src/shared/locales/en-US/*.ts`（common/shell/settings/extensions/tools/pages/chat/database/main/services），由 `index.ts` 合并；新增或修改 `t('…')` 文案必须同步补英文词条，占位符名称与数量必须与中文键一致
- 共享契约（`src/shared/*.ts`）只输出带 `{p0}` 等占位符的中文模板，不直接调用 `t()`；由渲染层或主进程在消费处翻译
- 主进程返回给渲染层的错误与原生对话框文案同样经 `services/i18n.ts` 的 `t()` 输出，不得硬编码中文字符串；`en-US` 下这些错误应为英文
- 语言状态：渲染层为响应式 `locale` ref 并用 localStorage `ntb_locale` 兜底，`App.vue` 在配置变更时重新 `setLocale` 即时生效；主进程在启动时读取已加载配置同步语言
- 新增语言 = `shared/i18n.ts` 的 `LOCALE_VALUES` / `LOCALE_OPTIONS` + 完整 `src/shared/locales/<locale>/` 目录 + 两套运行时同步 + 覆盖测试；不得只翻译部分界面
- 禁止：模板/脚本硬编码可见 UI 文案、拼接已翻译片段（应按整句作为键）、翻译或改写英文目录的键名

## 9. IPC 契约流程

新功能必须四处同步，缺一不可（`tests/ipcContract.spec.ts` 会校验）：

1. `src/shared/ipc.ts`：新增 channel + method（通道名与 `IPC_METHODS` 方法名）
2. `src/main/ipc/`：注册 handler
3. `src/preload/`：暴露桥接（自动生成）
4. `src/renderer/src/ipc/`：新增 IPC 包装

通道名必须来自 `IPC_CHANNELS`，渲染层只能经 `@/ipc` 调用，禁止手写字符串或直接访问 `ipcRenderer`。`renderer/src/api/`（调用门面、降级与回退）与 `main/ipc/`（特权实现、来源校验）的职责边界及「是否需要 Node.js / 系统级权限」的判定标准见 §7.16 末条。

## 10. 工具注册流程

新增工具页 = 视图组件 + 路由 + `src/shared/navTools.ts` 注册项（含 `menuGroup`，需要托盘入口加 `trayGroup`）。注册表驱动侧边栏、菜单、托盘、首页与全局搜索，禁止绕过注册表硬编码入口。

三个"工具"概念不可混用：

| 概念             | 定义位置                                                                 | 含义                                                                                |
| ---------------- | ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| 导航工具 navTool | `src/shared/navTools.ts`                                                 | 用户可见的功能页面入口（侧边栏/菜单/托盘/搜索），不参与 AI 调用                     |
| 技能 skill       | `src/main/skills/builtin/*/skill.json` + `services/extensions/skills/index.ts` | 提供给 AI 的工具能力（内置 + 安装 + 市场），源码 `handler.ts` 构建为 `handler.js` 执行 |
| AI 工具 aiTool   | `services/agent/chat.ts` 组装、`services/agent/toolPolicy.ts` 分级       | 一轮对话中模型可调用的函数（含 MCP 工具 `mcp__server__tool`），受审批与结果预算约束 |

新增用户页面改 `navTools.ts`；新增 AI 能力改 skill；两者都不允许在对方注册表里挂条目。

侧栏置顶由 `app.pinned_tools` 持久化（`shared/navTools.ts` 的 `normalizePinnedTools` / `PINNED_TOOLS_MAX = 8`）：只有 `isPinnableTool` 的页面可置顶（排除首页、设置页、隐藏项与扩展分组），`AppShell` 首段渲染「已置顶」，折叠或窄栏时隐藏置顶按钮；新增页面无需额外登记即可被置顶。

## 11. AI 助手模块约束

- 系统提示只保留全局规则与安全约束，领域细节交给工具 schema；`SYSTEM_PROMPT` 保持在 1200 字符/900 tokens 内，由 `agent/prompts.spec.ts` 守卫；MCP 连接器在 core 模式通过 tool-search 按需加载。
- 单 Agent 循环位于 `src/main/services/agent/chat.ts`；新流式事件必须同时实现主进程发射端与 `Chat.vue` 的 `handleStreamChunk`
- 轮次预算在 `services/agent/budget.ts`：`computeIterationBudget` 取 `max(计划步数 + 4, ceil(上限 × 0.7))`，下限 6，封顶 `ai_agent_max_iterations`；重规划后直接提升到配置上限，预算不回缩；工具自动晋升后的重试轮不消耗预算；已用轮次达到 80% 时向模型注入一次收束提醒。任务截止时间统一并入 `shouldStop`（模型流、工具批次、规划请求都会中止），审批等待时长不计入截止时间；超时后仍执行一次无工具收尾总结（`TIMEOUT_FINAL_PROMPT`），停止操作会立即结算该请求的全部待审批项
- 审批生命周期对渲染层完全可见：`chatApprovalRequest` 携带 `expiresAt`/`timeoutMs`（卡片倒计时），主进程无论允许、拒绝、超时还是随停止结算都必须推送 `chatApprovalResolved { approvalId, reason }`，reason 为 `allowed | denied | timeout | cancelled`，卡片据此区分「已超时未确认」与「已随任务停止」；`approval_needed` 通知每次运行最多一次，且仅窗口不在前台时触发，点击直达对应会话
- 运行感知由渲染层 `composables/chatAttention.ts` 的 `{ running, approvals, unread }` 统一驱动：标题栏提醒胶囊与侧栏 `/chat` 角标只读这一份状态；会话运行中显示转圈、非当前会话完成计未读。异常终止（`timeout | max_steps | error`）摘要默认展开并提供「重试」「调整轮次与时长」（跳转 `/settings?tab=assistant`），停止后消息标注「已停止 · 可继续」，无菜单/弹窗时 Esc 直接停止
- 思考参数是服务商私有的，改动只在对应 `services/ai/providers/*` 的 `applyThinkingOptions` 内进行
- 用量统计经 `tokens.ts` 归一化；上下文压缩由渲染层在窗口用量 70% 时触发，不得进入流式路径
- 人设、温度、分场景模型（`planner` / `compression`）、审批策略等行为配置以 `src/shared/aiBehavior.ts` 为准（含长度上限、旧值兼容与 `normalize*`）；新增枚举/默认值只改这里；就地 AI（`ai/inline.ts`）与对话共用同一份行为配置
- 可调运行参数：`ai.retry { attempts 0–5, base_delay_ms 200–5000 }` 由 `ai/retry.ts` 消费（配置层校验），`ai.usage.show` 控制聊天页用量显示；日志级别 `app.log_level` 经 `shared/logLevels.ts`（`LOG_LEVEL_VALUES` / `LOG_LEVEL_OPTIONS` / `normalizeLogLevel`）规范化，并由 `utils/logger.ts` 的 `applyLogLevel` 在配置加载与保存时应用
- 工具风险分级与审批在 `services/agent/toolPolicy.ts`：新内置工具必须在 `classifyToolRisk` 中登记（未登记工具默认按写入处理并触发审批），按 `needsApprovalForPolicy` 门控；文件写入先出 dry-run 预览
- 同一轮工具并行由 `services/agent/toolExecution.ts` 调度：全只读批次并行度翻倍（上限 8）；文件作用域取自 `toolWriteScope`，同一路径的读/写与写/写互斥，无法确定作用域的写工具（通配）独占运行；每次 file-ops 读取由 `services/agent/fileMap.ts` 记入会话文件地图（单文件与批量都记录，写入/移动/删除会失效对应条目），file-ops `map` 操作只返回常量大小的已读文件清单（最多 40 条，最多保留 60 个文件）
- 工具加载方式 `ai.agent.tool_loading`（`core | all`，默认 `core`）定义在 `shared/aiBehavior.ts`：`core` 模式每轮只携带 `CORE_TOOL_NAMES` 与已激活工具（最多 12 个，预算为上下文窗口的 20%），其余工具与 MCP 连接器由内置 `tool-search` 技能按关键词检索激活，模型直接调用未加载工具时会自动晋升并提示重试；目录检索与裁剪逻辑在 `services/agent/toolCatalog.ts`，显式传入 `options.tools`（如子代理）时强制 `all`，并通过 `allowedTools` 在执行层再次拒绝越权工具；子代理内部最多 6 轮。需要常驻的内置工具必须登记进 `CORE_TOOL_NAMES`
- 长任务结束、图床上传、备份等结果提醒统一走 `services/notifications.ts` 的 `notify(key)`，开关配置来自 `shared/notifications.ts`；`agent_done` 按终止原因给出 success / warning / error 级别，并携带 `/chat?session=…` 目标，通知中心与系统通知点击后都跳转到该会话

## 12. 网络与外部请求

- 业务代码的所有外部 HTTP 请求必须使用 `src/main/services/network/` 的 `netFetch` / `createRequest`，确保代理与镜像源生效；禁止直接调用 `fetch`
- 代理模式为 `system | direct | manual`（HTTP / SOCKS5 + 绕过列表），镜像源覆盖 ClawHub、MCP registry 与更新源；schema 与默认值在 `src/shared/network.ts`，由 `applyNetworkConfig()` 应用到 Electron session
- MCP 等子进程通过 `getNetworkEnv()` 注入代理环境变量
- 第三方来源（ClawHub、官方 MCP registry 等）经 `extensions/clawhub.ts` / `extensions/mcpRegistry.ts` 访问，均走上述网络层

## 13. 插件与扩展

- 插件 = 技能（instructions）+ 连接器（MCP），schema 与校验在 `src/shared/pluginBundle.ts`；安装/卸载统一经 `services/extensions/pluginInstaller.ts`，禁止手写落盘逻辑
- 沙箱动作 = `plugin.json` 的 `sandbox.actions` 声明式能力（toolbox / http / storage），规范化与权限派生在 `shared/pluginSandbox.ts`，执行在 `services/extensions/pluginSandbox.ts`：不运行插件代码、不引入新依赖，HTTP 仅允许声明主机（含重定向校验），存储按插件隔离并限额；首次运行按 manifest 哈希弹窗确认权限，授权记录写入注册表，卸载时清理本地数据
- 扩展管理 UI 按 插件/技能/连接器 分类；用户技能覆盖/禁用走 `shared/skillOverrides.ts`
- 插件生命周期：安装新版本前备份旧技能、连接器与包体；同包更新覆盖并保留原 `enabled` 状态，失败自动回滚到备份；`setPluginEnabled` 同步 `extensions.disabled_skills` 与连接器 `enabled`；`rollbackPlugin` 恢复上一版本后删除备份；`uninstallPlugin` 一并清理技能、连接器、沙箱存储与备份
- 停用插件不得存在执行旁路：`skillsExecute` 对 `disabled_skills` 中的技能直接拒绝，MCP 重载跳过未启用的连接器
- 第三方技能脚本执行前必须经原生弹窗显式授权（`extensions/skillApproval.ts`，按脚本 SHA-256 哈希记录在 `skill-approvals.json`，脚本更新后重新询问）；`skillsApproval` / `skillsApprove` 提供状态查询与授权，内置技能无需授权。授权后默认在 `extensions/skillSandbox.ts` 子进程沙箱中运行：Node `--permission` 仅允许读取技能目录、写入工作区与独立沙箱临时目录，禁止子进程；handler 仅支持自包含脚本（含相对导入/`require` 时回退内联并在日志告警），上下文中的 database/snapshots/runChat 等能力在沙箱内不可用；`skill.json` 设 `"sandbox": "inline"` 或环境变量 `NTB_SKILL_SANDBOX=off` 可显式关闭
- 连接器传输支持 `stdio | http | sse`（`shared/mcp.ts` 的 `MCP_TRANSPORTS`，`streamable-http` / `http-sse` 等写法归一化）；HTTP/SSE 请求走 `netFetch`（代理与自定义 header 生效），SSE 先等待 `endpoint` 事件再回传消息，连接中断触发重连提示
- MCP 工具调用审计写入数据目录 `mcp/audit.jsonl`（`extensions/mcpAudit.ts`，最多 500 条，仅记录参数键名不记录取值，文件 0600）；查看与清空经 `mcpAudit` / `mcpAuditClear` IPC
- 新增插件类型必须同步更新 schema、校验、测试与扩展管理界面

## 14. 配置兼容

- 配置键变更必须保留旧键读取兼容，经 `src/main/services/config/` 归一化默认值
- 每类配置在 `src/shared/<domain>.js` 提供 `normalizeXxx`，config.ts 只负责编排调用，不重复定义枚举或默认值
- `app` 下的 `onboarding_done`（首次启动引导）与 `pinned_tools`（侧栏置顶，最多 8 条）：`onboarding_done` 显式设置优先，否则按 `first_launch_done === true` 推断，保证老用户升级后不再弹引导、全新配置仍会引导；`pinned_tools` 经 `normalizePinnedTools` 按注册表校验并去重
- 密钥字段（AI `keys`、图床 password 字段、MCP `env` / `headers`）回传渲染层前统一脱敏为 `********`（`shared/secrets.ts` 的 `maskConfigForRenderer`），保存时用 `restoreMaskedAiApiKeys` / `restoreMaskedImageHostSettings` / `restoreMaskedMcpServers` 回填已存密钥；同步白名单只包含 `ai.retry` / `ai.usage` 等非敏感字段
- 团队托管配置由 `src/shared/managedProfile.ts` 维护白名单路径与解析/覆盖逻辑，`services/managedProfile.ts` 在配置目录存放 `managed-profile.json`（本地文件导入或 http/https 拉取，2 MB 上限）；`config.ts` 在加载与保存时统一应用覆盖，托管值始终优先于本机修改，取消托管按 `restore` 快照恢复。白名单只能包含策略字段，禁止纳入密钥、数据库连接或 MCP 凭据
- 跨设备同步由 `src/shared/syncBundle.ts` 维护分区白名单与合并逻辑，`services/sync/syncService.ts` 把非敏感设置快照写入用户选定的共享文件夹（`ntoolbox-sync.json`，1 MB 上限），本机同步状态存配置目录 `sync-state.json`（0600，state v2）；每个分区按修改时间较新者生效并上报冲突，合并时对超前 15 分钟以上的时间戳按当前时间封顶；本机无同步记录的分区不参与「较新」比较（首次同步以共享文件为准，避免新设备默认值覆盖远端），更换同步文件夹会清空本机分区基线；应用远端数据时只接受白名单字段；密钥、数据库连接、MCP 凭据与设备路径（如 SQL 生成器 base_path）不得进入同步文件。同步前先 `previewSync` 预览应用/推送/冲突，再由用户确认执行；共享文件损坏、过大、不可读或与口令状态不匹配时返回可恢复错误码（`remote-invalid` / `remote-size` / `read-failed` / `locked` / `plaintext`），用户可选择「以本机覆盖」，覆盖前把原文件重命名为 `ntoolbox-sync.json.broken-<时间戳>`。分区级开关（`disabled_sections`）让停用分区既不写入本机也不应用远端，但共享文件中的远端副本保留；可设置同步口令，`syncCrypto.ts` 用 scrypt + AES-256-GCM 加密快照，口令经 `utils/crypto` 加密后只存本机 `sync-state.json`；`startAutoSync` 在启动 15 秒后及每 10 分钟自动同步已启用的同步文件夹
- 存储目录由 `src/main/utils/appPaths.ts` 解析、`storageLayout.ts` 在启动最早期应用：目录名固定为 `ntoolbox`，不随 app name 变化；Linux 遵循 XDG（配置 `$XDG_CONFIG_HOME/ntoolbox`、数据 `$XDG_DATA_HOME/ntoolbox`、缓存 `$XDG_CACHE_HOME/ntoolbox`、日志 `$XDG_STATE_HOME/ntoolbox/logs`），Windows 配置在 `%APPDATA%\ntoolbox`、数据/缓存/日志在 `%LOCALAPPDATA%\ntoolbox`，macOS 用 `~/Library/Application Support|Caches|Logs`
- 角色分离：配置目录放 `config.json`（及 `.bak` / `.previous`）、`.dbkey`（及 `.previous`）、`sync-state.json` 与一次性 `.layout-migrated` 标记；数据目录放 SQLite、`memory/`、`skills/`、`plugins/`、`agent/{runs,results,snapshots}/`、`mcp/`、`password-vault.json`；Chromium profile 走缓存目录；日志走日志目录
- 旧布局（userData 根目录平铺）由 `layoutMigration.ts` 一次性迁移，并同步改写 SQLite 内的绝对路径；新 Chromium profile 已有同名条目时，纯缓存（`Cache`、`Code Cache` 等）直接删除旧副本，状态数据重命名为 `<name>.previous` 保留；迁移后清理空的旧根目录与配置目录空壳，配置目录若仍出现已知 Chromium 条目则按体积告警；迁前无 `.layout-migrated` 标记时，开发版仓库根 `config.json` 若比目标文件更新则接管（原文件备份为 `config.json.previous`）；随后 `storageLayout.ts` 用配置中的真实密文在候选密钥（配置目录、仓库根、旧 userData 根）中选出能解密的那把替换为 `.dbkey`（被替换的密钥保留为 `.dbkey.previous`），标记写入后不再重复接管；禁止在 userData 根目录新增散落文件，禁止重新引入按 app name 推导的目录
- 本地 SQLite 表统一约定：每张表必须包含 `id`、`created_at`、`updated_at` 三列，仓储写入时同步维护；schema 变更只能向 `src/main/services/sqlite/schema.ts` 追加迁移条目（`PRAGMA user_version`），不得改写既有条目，该约定由 `src/main/services/sqlite/sqlite.spec.ts` 校验
- 仓储通用层在 `src/main/services/sqlite/repositoryKit.ts`：串行写队列（`createWriteQueue` / `createStorageWriter`）、分页（`resolvePage` / `queryPage`）、插入与 upsert（`insertStatement`）、保留裁剪（`retentionStatement`）、`app_state` 读写与 JSON 行解析统一复用；仓储文件不得再各自维护 `writeQueue` / `clampLimit` / `parsePayload` 副本，由 `tests/repositoryKit.spec.ts` 校验
- 软件表结构与关系集中在 `src/main/services/sqlite/tableCatalog.ts`：`TABLE_SPECS` 声明列、主键、索引与逻辑关系（`cascade` / `none`），`TABLE_COLUMNS` 供仓储取列名，`cascadeDeleteStatements` / `truncateTableStatements` 按关系生成删除语句；`tests/tableCatalog.spec.ts` 校验目录与迁移后的实际 schema 一致，仓储不得再写本地列名数组

## 15. 测试与验证

- 每次交付前运行完整 `npm run test`（当前 237 个测试文件 / 1681 项，全绿为准）
- 主进程模块禁止在 import 时访问 `electron` 的 `app`（vitest node 环境无 electron mock）
- 共享契约（`src/shared/*.ts` 的 `normalize*`）必须有单元测试；IPC 契约由 `tests/ipcContract.spec.ts`、注册由 `tests/ipcRegistration.spec.ts` 兜底
- 多语言改动必须通过 `tests/i18n.spec.ts`：`src/renderer/src` 与 `src/main` 中所有字面量 `t('…')` 键都要有 en-US 词条，且占位符一致；新增或修改文案时同步补词条
- **UI 改动必须实测**：启动隔离实例（独立端口 + 独立 `XDG_CONFIG_HOME`），用 CDP 截图验证宽窗/窄窗/明暗主题；不得占用或干扰用户正在运行的开发实例（5173）与数据库容器（mysql57/redis）
- 界面涉及语言的改动需在隔离实例中分别以 zh-CN / en-US 逐页巡检，确认无渲染异常与空白页
- 隔离实例结束后按已验证的 PGID 终止，并清理临时目录与截图
- 涉及数据库的功能用一次性容器验证，不得触碰用户现有容器

## 16. 安全红线

- 不提交密钥、token、`config.json` 等敏感文件
- 所有 IPC handler 校验入参；外部内容（网页、MCP 返回、AI 输出）按不可信数据处理，提示注入标记走 `services/agent/promptSafety.ts`
- 文件操作必须走 dry-run / 审批门控：`agent/toolPreview.ts` 生成预览、`agent/snapshots.ts` 生成可回滚快照、`agent/runTrace.ts` 记录运行轨迹
- 数据库变更写入 `services/database/dbAuditLog.ts` 审计日志；不做绕过审计的破坏性快捷实现
- 凭据轮换：AI Key、图床密码字段、MCP `env` / `headers`、数据库连接密码都在设置页重新保存即完成轮换，旧密文不再保留；不提供自动轮换与历史版本留存（避免多份密文并存扩大攻击面）。审计覆盖 MCP 工具调用（`mcp/audit.jsonl`）、敏感复制（活动时间线，只记事件不记内容）与数据库结构/操作变更（`dbAuditLog`）

## 17. 发布、升级与回滚

### 17.1 发布清单

- 版本号只改 `package.json` 的 `version`；`appId` 固定为 `APP_ID`（`src/shared/constants/app.ts`），不得随版本变化
- 必须全绿：`npm run test`、`npm run lint:check`、`npm run format:check`、`npm run test:e2e`（真实业务流：HTTP 请求、HTTP 工作区、计划任务、暂存架、文件管理器）
- 三平台分别 `npm run build:win` / `build:linux` / `build:mac`，产物在 `release/`；构建前确认 `npm run build:jdbc` 产出的 `resources/jdbc` 为最新
- 发布说明必须覆盖：新功能、修复、安全/权限变化、配置或数据迁移、回滚须知；涉及配置键、SQLite schema、存储布局的改动必须单独列出
- 安全修复未公开前不在发布说明中给出复现细节

### 17.2 升级兼容保证

- 旧配置键只增不改：由 `services/config/` + `src/shared/<domain>.js` 的 `normalize*` 归一化，旧键读取兼容（§14）
- SQLite 只追加迁移（`schema.ts`，`PRAGMA user_version`），不得改写既有条目（`src/main/services/sqlite/sqlite.spec.ts` 校验）
- 存储布局迁移（`layoutMigration.ts`）只在首次运行执行并写入 `.layout-migrated` 标记；`config.json.previous` / `.dbkey.previous` 是自动接管前的回滚备份，发布说明需提示保留
- 引导与置顶等用户可见状态按 `first_launch_done` 等推断（§14），升级后不得重复弹引导
- 升级前建议在设置 → 存储执行一次应用备份（manifest 带 sha256 校验，恢复前自动校验）

### 17.3 回滚演练（每次正式发布前至少一次）

1. 用上一个正式版本启动全新隔离实例，写入测试数据（连接、HTTP 集合、计划任务、暂存架），退出
2. 用应用备份功能把配置 + `.dbkey` + 数据库快照到临时目录
3. 安装当前版本启动同一 profile，确认：引导不重复、配置/凭据可用、SQLite 打开无迁移错误、旧数据可见、设置页与诊断导出正常
4. 模拟回滚：恢复第 2 步备份（或重装上一版本后用其备份恢复），确认上一版本仍能读取数据；若上一版本不识别新 schema，回滚必须依赖升级前的应用备份，而不是直接降级安装
5. 把演练结论（通过 / 发现的问题与处理）写入当次发布说明

- 降级安装不支持自动 schema 回退：SQLite 迁移不可逆，回滚路径 = 升级前应用备份 + 重新安装旧版本
- 演练必须使用隔离 `XDG_CONFIG_HOME` / `XDG_DATA_HOME` 目录，不得操作用户日常 profile

### 17.4 发布说明模板

```md
## vX.Y.Z (YYYY-MM-DD)

### 新功能
- ...

### 修复
- ...

### 安全与权限
- ...

### 配置与数据迁移
- 配置键 / SQLite schema / 存储布局是否有变化；升级前备份提示

### 回滚须知
- 是否引入不可逆 schema 迁移；回滚步骤与备份位置
```
