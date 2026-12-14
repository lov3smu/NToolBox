# MOTION-01 动效与 reduced-motion 审计报告

> 审计任务：MOTION-01（清点 `transition/animation` duration、是否触发布局、`prefers-reduced-motion` 覆盖；标记必要/可疑的 >250ms 例外）。  
> 本报告**只做审计**，不包含 MOTION-02 整改；未改动任何生产代码、测试、`package.json`、`AGENTS.md`、`README`、计划文档或构建产物，也未提交 git。审计过程未启动/构建 Electron，未接触 5173 开发实例或数据库容器。
>
> 后续：MOTION-02 已按本审计整改，结果、保留例外和限制见 [MOTION-02 整改报告](../engineering-baselines/motion-02-remediation.md)；本文件保留审计时点数据。

## 0. 结论摘要

- **范围与总量**：扫描 `src/renderer/**/*.{css,scss,vue}` 共 **297** 个文件，其中 **93** 个文件含有效/无效动效声明；共清点到 **359** 条 `transition`/`animation` 效果声明（`transition` 313、`animation` 46）。按声明去重后 **350 条有效**（304 transition + 46 animation），另有 **9 条无效声明**（复合 token 误用，见 §2.3）。所有有效声明时长均可解析，**无未知时长**。
- **>250ms**：有效声明中 **22 条**（全部是 animation，占 6.3%）：20 条无限循环（15 条加载/运行指示器、4 条流式/呼吸提示、1 条流式光标）+ 2 条单次（`slideDown` 300ms、搜索定位高亮 1600ms）。**有效 transition 中没有 >250ms 的条目**。`--transition-slow: all 0.3s ease` 已定义但仓库内没有使用。
- **布局触发**：304 条有效 transition 中 **185 条（60.9%）** 会/可能触发布局：**168 条**过渡属性为 `all`（166 条来自 `transition: var(--transition-fast|normal)` 整条复合 token，另 2 条是 MCP 设置面板中的显式 `all var(--motion-base) ease`），**17 条**显式包含 `width/height/grid-template-rows/padding` 等布局属性。46 条 animation 的 keyframes 均未使用布局属性（仅 transform/opacity/translate/scale/background/box-shadow）。
- **reduced-motion**：
  - 304 条有效 transition 全部通过全局 token 在 `@media (prefers-reduced-motion: reduce)` 下把时长降为 1ms，**0 条完全未覆盖**；但 1ms 不是 `none`，且 `all` 仍会走一次布局变化，不能等同于“关闭过渡”。
  - 46 条 animation：**28 条**由全局 motion token 降到 1ms（其中 4 条 pulse 另有本地 none）、**3 条**仅靠本地 `animation: none`、**5 条**本地只把速度从 0.8–0.9s 放慢到 2–3s（仍为 infinite）、**10 条完全未覆盖**（9 条循环指示器 + `error-toast` 300ms）。
  - 全局 reduced token **没有覆盖 `--spinner-duration`**（`styles/global/tokens.css:214` 定义，221–233 的 reduce 块未重定义），这是 5 条 spinner 未覆盖的直接原因之一。
  - 还有 **7 处 JS 平滑滚动**未读取 reduced-motion（见 §3.4），依赖样式 xterm/CodeMirror 也未接入 reduced-motion。
- **最重要的风险**（按 MOTION-02 处理优先级）：
  1. 9 条无效 `transition` 声明根本不会生效（`var(--transition-*)` 被当作时长拼在属性名之后）。
  2. 168 条 `all` 过渡 + 17 条显式布局过渡，是大范围重排和“改一个 hover 触发全属性过渡”的来源。
  3. reduced-motion 下仍有 9 条无限 spinner 在转、`error-toast` 仍在动；5 条仅减速未停用。
  4. JS 平滑滚动、xterm（800ms）与 CodeMirror（1.2s 光标闪烁）绕过了 CSS token/本地 reduced 规则。

> 统计口径：一条多属性 `transition: a 120ms, b 160ms` 计为 **1 条声明**；摘要时长取该声明内的**最大时长**，附录逐条列出各属性实际时长。详细口径见 §1。

## 1. 环境、范围与口径

### 1.1 环境与基线

- 日期：2026-12-22（Asia/Shanghai）
- 仓库：`/home/lov3smu/projects/NToolBox`；分支 `develop`；基线提交 `a3eb04f`；审计开始时工作区已有 77 项未提交改动（本报告所在目录 `docs/engineering-audits/` 为本审计新增）。
- 运行时：Linux x64（kernel 7.0.0）、Node v24.24.0、Electron 41.2.0、Vue 3.4.x、`@xterm/xterm` 6.0.0、`@codemirror/view` 6.43.15。
- 方法：静态源码扫描 + 轻量 Python 解析（见 §5）。**未构建、未启动 Electron、未运行 UI/e2e 测试**；因此所有“触发场景”均为从选择器/类名/关键帧推断，不是运行时采样。

### 1.2 范围

- 纳入：`src/renderer/**/*.{css,scss,vue}` 中全部 `<style>` 块（含 scoped、CSS Modules、SCSS 嵌套与 `@media` 内声明）；按 token 解析时长；同时检查了 `<Transition>`/`<TransitionGroup>`、`:style` 绑定、TS 中的 WAAPI/smooth scroll、`prefers-reduced-motion` 的 TS 分支，以及直接依赖样式。
- 依赖样式：`src/renderer/src/views/terminal/index.vue:173` 直接导入 `@xterm/xterm/css/xterm.css`；另检查了 `@codemirror/view` 运行时注入的光标样式（§2.5）。没有对其他 `node_modules` 中可能由 JS 注入的样式逐一穷举（见 §1.3 限制）。
- Vue 过渡：共 **17 个** `<Transition>`/`<TransitionGroup>` 开标签，覆盖 **14 个 name**（`page`、`dock-slide`、`approval-item`、`pop-fade`、`dot-swap`、`fade`、`ext-install-pop`、`plugin-source-pop`、`menu-pop`、`date-picker-pop`、`toast`、`hover-popover`、`notify-pop`、`split-menu-pop`），均能找到对应 CSS 规则；对应 enter/leave 规则已并入附录 A/B，未重复计数。
- 未纳入主清单的声明：`transition: none` / `animation: none`（作为 reduced-motion/覆盖证据单独引用）、单独列出的 `animation-delay`/`animation-duration`/`transition-delay` 等子属性（例如 `WindowControls.vue:178` 的 0.22s delay）、`@keyframes` 帧声明本身、`requestAnimationFrame` 滚动节流/视口限制等非动效 JS 逻辑、JS 的 WAAPI 与 `behavior: 'smooth'`（单独列于 §3.4）。
- 计数单位：只对 `transition`/`animation` 简写且值不为 `none` 的声明计数；多属性简写算 1 条；多行声明合并为 1 条并取首个非空白字符所在行号。声明内多个属性使用不同时长时，摘要按最大时长归类，附录列出全部时长。

### 1.3 Token 解析与已知限制

- 解析映射（来自 `src/renderer/src/styles/global/tokens.css:203-214`）：`--motion-fast 120ms`、`--motion-base 160ms`、`--motion-panel 180ms`、`--motion-slow 220ms`、`--motion-pulse 1400ms`、`--motion-ease cubic-bezier(0.2, 0, 0, 1)`、`--spinner-duration 0.8s`、`--transition-fast all 0.15s ease`、`--transition-normal all 0.2s ease`、`--transition-slow all 0.3s ease`；`var(--motion-fast, 0.16s)` 这类回退值按 token 实际值解析（如 `workspace-card.css` 的 120ms）。所有有效声明都有明确时长，**未知时长 = 0**。
- 复杂度限制：触发场景是由选择器/类名静态推断（例如 `.btn` 推断为 hover/focus/active，`.appSidebar` 推断为状态切换），不一定覆盖真实交互入口；`<Transition>` 的动态挂载点需按组件实际行为核验。
- 本地 reduced-motion 规则归结为“完全关闭/仅减速/全局 token”三类，覆盖结论见 §3；未运行系统 `prefers-reduced-motion: reduce` 下的真实 Electron 页面。

## 2. 清单统计与关键发现

### 2.1 总量与时长分布

| 指标 | 数量 |
| --- | ---: |
| 扫描文件（css/scss/vue） | 297 |
| 含有效/无效效果声明的文件 | 93 |
| 效果声明总数（含无效） | 359 |
| 有效 transition | 304 |
| 有效 animation | 46 |
| 无效 transition 声明（复合 token 误用） | 9 |
| >250ms 有效声明 | 22（全部 animation） |
| infinite animation | 20 |
| 布局/潜在布局 transition | 185 |

| 时长（每条声明取最大值） | transition | animation | 合计 |
| --- | ---: | ---: | ---: |
| 120ms | 74 | 8 | 82 |
| 150ms | 136 | 0 | 136 |
| 160ms | 29 | 5 | 34 |
| 180ms | 12 | 10 | 22 |
| 200ms | 30 | 0 | 30 |
| 220ms | 23 | 1 | 24 |
| 300ms | 0 | 1 | 1 |
| 700ms | 0 | 2 | 2 |
| 800ms | 0 | 9 | 9 |
| 900ms | 0 | 4 | 4 |
| 1000ms | 0 | 1 | 1 |
| 1400ms | 0 | 4 | 4 |
| 1600ms | 0 | 1 | 1 |
| **合计** | **304** | **46** | **350** |

注：3 条 transition 声明在不同属性上使用不同时长（摘要取最大值）；完整逐条记录见附录 A。有效 transition 最大时长为 220ms；`--transition-slow: all 0.3s ease` 虽定义但未被使用。

### 2.2 布局触发统计

- **168 条**有效 transition 的过渡属性包含 `all`（其中 166 条来自直接使用 `transition: var(--transition-fast|normal)`，2 条是 `MCP` 设置面板里的显式 `all var(--motion-base) ease`）。`all` 表示当前元素所有可动画属性都进入过渡：一旦状态/JS 改动 `width/height/top/left/margin/padding/border-width` 等，就会触发布局。附录 A 的“布局”列为 `是（all，潜在）`。
- **17 条** transition 显式包含布局属性（下表）。按出现次数（含同一属性多次）为：`width` 8、`grid-template-rows` 6、`max-width` 2、`max-height` 1、`padding` 1、`flex-basis` 1、`min-width` 1、`border-left-width` 1。
- **46 条 animation 均不触发布局**：所有 `@keyframes` 的动画属性仅为 `opacity`、`transform`、`translate`、`scale`、`background`、`box-shadow`；`settings-search-hit` 为 `background/box-shadow`（绘制属性），其余为合成层属性。附录 B 逐条给出 keyframes 属性。
- 显式布局 transition 清单：

| 文件:行 | 选择器 | 布局属性 | 时长 |
| --- | --- | --- | --- |
| src/renderer/src/components/base/TabBar/style.module.scss:77 | `.tabBarIndicator` | `width` | 160ms / 120ms |
| src/renderer/src/components/business/AppShell/style.module.scss:38 | `.appSidebar` | `width` | 220ms |
| src/renderer/src/components/business/AppShell/style.module.scss:107 | `.navSectionTitle` | `max-height, padding` | 120ms |
| src/renderer/src/components/business/AppShell/style.module.scss:287 | `.navLabel` | `max-width` | 120ms |
| src/renderer/src/components/electron/UpdateDialog/styles/update-dialog.scss:290 | `.update-history-collapse` | `grid-template-rows` | 180ms |
| src/renderer/src/components/electron/UpdateDialog/styles/update-dialog.scss:553 | `.update-progress-bar` | `width` | 220ms |
| src/renderer/src/styles/password.css:289 | `.strength-fill` | `width` | 220ms |
| src/renderer/src/views/chat/styles/context-panel.css:12 | `.context-resize-handle` | `flex-basis, width` | 180ms / 120ms |
| src/renderer/src/views/chat/styles/context-panel.css:52 | `.context-panel` | `border-left-width, min-width, width` | 180ms / 120ms |
| src/renderer/src/views/chat/styles/message-thread.css:152 | `.is-motion .step-reveal, .is-motion .plan-reveal, .is-motion .reflection-reveal, .is-motion .approval-reveal` | `grid-template-rows` | 180ms |
| src/renderer/src/views/chat/styles/message-thread.css:653 | `.approval-item-enter-active, .approval-item-leave-active` | `grid-template-rows` | 120ms |
| src/renderer/src/views/chat/styles/rail-groups.css:132 | `.rail-group-body` | `grid-template-rows` | 180ms |
| src/renderer/src/views/password-manager/components/PasswordGeneratorDialog/PasswordGeneratorDialog.vue:621 | `.strength-progress` | `width` | 220ms |
| src/renderer/src/views/settings/components/ImageHostSettingsPanel/ImageHostSettingsPanel.vue:778 | `.provider-collapse` | `grid-template-rows` | 220ms |
| src/renderer/src/views/settings/styles/settings-providers.css:285 | `.provider-collapse` | `grid-template-rows` | 220ms |
| src/renderer/src/views/settings/styles/settings-shell.css:49 | `.settings-sidebar` | `width` | 220ms |
| src/renderer/src/views/wechat-formatter/styles/wechat-formatter.scss:229 | `.wx-preview-card` | `max-width` | 220ms |

> 设计规范冲突提示：`.agents/rules/ui-design.md:104` 明确规定可折叠卡片使用 `grid-template-rows: 0fr → 1fr` 展开动画；因此上表 6 条 `grid-template-rows` 中属于服务商/设置折叠卡片的部分，与 MOTION-02 “布局位置变化优先 transform/opacity”存在规范层面的冲突，应由负责人决定保留为文档化例外还是调整规范与实现，不要在审计阶段直接改规则。

### 2.3 无效的 transition 声明（9 条，最高优先级缺陷）

`--transition-fast/normal/slow` 是**完整的复合简写**（如 `all 0.15s ease`），不是时长 token。以下 9 处把它放在属性名后面（如 `transition: transform var(--transition-fast)`），解析后变成 `transform all 0.15s ease`，一条 shorthand 中出现两个属性名，**var 展开后整条 shorthand 无效，不会产生过渡**；这不是“时长未知”，而是根本没有过渡效果。

| 文件:行 | 选择器 | 原声明（无效） | 说明 |
| --- | --- | --- | --- |
| src/renderer/src/styles/dev-tools.css:83 | `.devt-chip` | `transition: color var(--transition-fast), border-color var(--transition-fast), background var(--transition-fast)` | `var(--transition-fast)` 展开为 `all 0.15s ease`，与前面的属性名并置后整条 shorthand 语法无效 |
| src/renderer/src/styles/template-center.css:47 | `.tpl-card` | `transition: border-color var(--transition-fast), background var(--transition-fast)` | `var(--transition-fast)` 展开为 `all 0.15s ease`，与前面的属性名并置后整条 shorthand 语法无效 |
| src/renderer/src/views/chat/styles/context-panel.css:252 | `.ctx-section-chevron` | `transition: transform var(--transition-fast)` | `var(--transition-fast)` 展开为 `all 0.15s ease`，与前面的属性名并置后整条 shorthand 语法无效 |
| src/renderer/src/views/chat/styles/layout-rail.css:171 | `.rail-section-chevron` | `transition: transform var(--transition-fast)` | `var(--transition-fast)` 展开为 `all 0.15s ease`，与前面的属性名并置后整条 shorthand 语法无效 |
| src/renderer/src/views/chat/styles/rail-groups.css:121 | `.rail-group-chevron` | `transition: transform var(--transition-fast)` | `var(--transition-fast)` 展开为 `all 0.15s ease`，与前面的属性名并置后整条 shorthand 语法无效 |
| src/renderer/src/views/database/styles/page.css:55 | `.shortcut-chevron` | `transition: transform var(--transition-fast)` | `var(--transition-fast)` 展开为 `all 0.15s ease`，与前面的属性名并置后整条 shorthand 语法无效 |
| src/renderer/src/views/database/styles/query.css:78 | `.query-splitter::before` | `transition: background var(--transition-fast)` | `var(--transition-fast)` 展开为 `all 0.15s ease`，与前面的属性名并置后整条 shorthand 语法无效 |
| src/renderer/src/views/profiles/index.vue:795 | `.profiles-env-tab` | `transition: color var(--transition-fast), border-color var(--transition-fast), background var(--transition-fast)` | `var(--transition-fast)` 展开为 `all 0.15s ease`，与前面的属性名并置后整条 shorthand 语法无效 |
| src/renderer/src/views/redis/styles/redis.css:849 | `.folder-chevron` | `transition: transform var(--transition-fast)` | `var(--transition-fast)` 展开为 `all 0.15s ease`，与前面的属性名并置后整条 shorthand 语法无效 |

所有 9 条均出现在非 `prefers-reduced-motion` 分支，修复后应确认这些元素确实产生预期过渡，并回归 hover/激活态。修复方向是改用单独时长 token（如 `var(--motion-fast)`）或显式属性 + 缓动，不要继续在单个属性后拼接复合 `--transition-*` token；具体改法留给 MOTION-02 设计与实现。

### 2.4 >250ms 条目与例外标记

有效声明中 >250ms 共 **22 条**，**全部为 animation**，没有 transition >250ms。分类如下：

- 无限循环（20 条）：
  - **15 条加载/运行指示器**（15 条 spinner/旋转或运行点）：`toastSpinner`、`navBadge.running`、`attentionDot.spin`、`preview-spinner`、`inline-ai-spinner`、`update-spinner`、`activity-spinner`、`ext-spinner`、`chat-mini-spinner`、`session-dot.is-run`、`clipboard-spinner`、`loading-spinner`、`mini-spinner`、`image-viewer` 的 `.spinner`、`generate-spinner`。
  - **4 条流式/思考/live 状态**：`ctx-live-dot.active`、`ctx-run.running .ctx-run-dot`、`thought-live span`（3 条 `thinking-breathe 1400ms`）与 `.loading-indicator span`（`bounce 1400ms`）。
  - **1 条流式光标**：`.stream-caret` 900ms `steps(1, end)`。
- 单次（2 条）：
  - `.error-toast` 的 `slideDown 300ms`（`styles/global/layout.css:252`）：仅比阈值多 50ms；keyframes 只改 `opacity/transform`；**当前没有 reduced-motion 覆盖**。建议纳入 MOTION-02 收敛到 ≤250ms 或复用 `--motion-*`，不要作为例外。
  - `.setting-row.is-search-hit` 的 `settings-search-hit 1.6s`（`views/settings/styles/settings-rows.css:51`）：仅改 `background/box-shadow`，已有本地 reduced `animation: none`；属于“搜索命中定位反馈”的产品例外候选，需确认是否保留 1.6s（或缩短到合理时长）。

判定规则与完整 22 条明细：

| 文件:行 | 选择器 | 场景/动画 | 时长 | reduced-motion | 判定建议 |
| --- | --- | --- | --- | --- | --- |
| src/renderer/src/views/settings/styles/settings-rows.css:51 | `.setting-row.is-search-hit` | `settings-search-hit → background, box-shadow`（单次） | 1600ms，once | 是（本地 none） | 产品例外候选：定位高亮；确认是否保留 1.6s（已有 RM none） |
| src/renderer/src/views/chat/styles/context-panel.css:169 | `.ctx-live-dot.active` | `thinking-breathe → opacity, transform`（循环） | 1400ms，infinite | 是（本地 none + 全局 token→1ms） | 例外候选：流式/思考/live 状态；已有 RM 覆盖 |
| src/renderer/src/views/chat/styles/context-panel.css:528 | `.ctx-run.running .ctx-run-dot` | `thinking-breathe → opacity, transform`（循环） | 1400ms，infinite | 是（本地 none + 全局 token→1ms） | 例外候选：流式/思考/live 状态；已有 RM 覆盖 |
| src/renderer/src/views/chat/styles/message-content.css:325 | `.loading-indicator span` | `bounce → transform`（循环） | 1400ms，infinite | 是（本地 none + 全局 token→1ms） | 例外候选：流式/思考/live 状态；已有 RM 覆盖 |
| src/renderer/src/views/chat/styles/thought-chain.css:97 | `.thought-live span` | `thinking-breathe → opacity, transform`（循环） | 1400ms，infinite | 是（本地 none + 全局 token→1ms） | 例外候选：流式/思考/live 状态；已有 RM 覆盖 |
| src/renderer/src/views/clipboard/styles/clipboard.scss:71 | `.clipboard-spinner` | `clipboard-spin → transform`（循环） | 1000ms，infinite | 是（本地 none） | 例外候选：加载/运行指示器；需决定 RM 表现 |
| src/renderer/src/components/business/AppShell/style.module.scss:237 | `.navBadge.running` | `nav-badge-spin → transform`（循环） | 900ms，infinite | 部分（本地缩短至 3s，仍 infinite） | 例外候选：加载/运行指示器；需决定 RM 表现 |
| src/renderer/src/components/business/AppTitleBar/style.module.scss:258 | `.attentionPill .attentionDot.spin` | `attention-spin → transform`（循环） | 900ms，infinite | 部分（本地缩短至 3s，仍 infinite） | 例外候选：加载/运行指示器；需决定 RM 表现 |
| src/renderer/src/views/chat/styles/message-content.css:81 | `.chat-message-text .stream-caret` | `stream-caret → opacity`（循环） | 900ms，infinite | 是（本地 none） | 例外候选：流式/思考/live 状态；已有 RM 覆盖 |
| src/renderer/src/views/chat/styles/rail-groups.css:180 | `.session-item .session-dot.is-run` | `session-run-spin → transform`（循环） | 900ms，infinite | 部分（本地缩短至 3s，仍 infinite） | 例外候选：加载/运行指示器；需决定 RM 表现 |
| src/renderer/src/components/base/Toast/style.module.scss:81 | `.toastSpinner` | `toast-spin → transform`（循环） | 800ms，infinite | 否 | 例外候选：加载/运行指示器；需决定 RM 表现 |
| src/renderer/src/components/business/ImagePreviewDialog/ImagePreviewDialog.vue:447 | `.preview-spinner` | `preview-spin → transform`（循环） | 800ms，infinite | 否 | 例外候选：加载/运行指示器；需决定 RM 表现 |
| src/renderer/src/components/business/InlineAiDialog/InlineAiDialog.vue:393 | `.inline-ai-spinner` | `inline-ai-spin → transform`（循环） | 800ms，infinite | 部分（本地缩短至 2s，仍 infinite） | 例外候选：加载/运行指示器；需决定 RM 表现 |
| src/renderer/src/components/electron/UpdateDialog/styles/update-dialog.scss:207 | `.update-spinner` | `update-spin → transform`（循环） | 800ms，infinite | 否 | 例外候选：加载/运行指示器；需决定 RM 表现 |
| src/renderer/src/styles/activity.css:122 | `.activity-spinner` | `activity-spin → transform`（循环） | 800ms，infinite | 部分（本地缩短至 2s，仍 infinite） | 例外候选：加载/运行指示器；需决定 RM 表现 |
| src/renderer/src/styles/extensions.css:311 | `.ext-spinner` | `ext-spin → transform`（循环） | 800ms，infinite | 否 | 例外候选：加载/运行指示器；需决定 RM 表现 |
| src/renderer/src/views/chat/styles/message-thread.css:243 | `.chat-mini-spinner` | `spin → transform`（循环） | 800ms，infinite | 否 | 例外候选：加载/运行指示器；需决定 RM 表现 |
| src/renderer/src/views/database/styles/results-editing.css:394 | `.loading-spinner` | `db-spin → transform`（循环） | 800ms，infinite | 否 | 例外候选：加载/运行指示器；需决定 RM 表现 |
| src/renderer/src/views/image-viewer/index.vue:824 | `.spinner` | `image-viewer-spin → transform`（循环） | 800ms，infinite | 否 | 例外候选：加载/运行指示器；需决定 RM 表现 |
| src/renderer/src/views/image-hosting/styles/image-hosting.scss:401 | `.mini-spinner` | `task-spin → transform`（循环） | 700ms，infinite | 否 | 例外候选：加载/运行指示器；需决定 RM 表现 |
| src/renderer/src/views/sql-generator/index.vue:627 | `.generate-spinner` | `generate-spin → transform`（循环） | 700ms，infinite | 否 | 例外候选：加载/运行指示器；需决定 RM 表现 |
| src/renderer/src/styles/global/layout.css:252 | `.error-toast` | `slideDown → opacity, transform`（单次） | 300ms，once | 否 | 可疑：仅 50ms 超阈值且无 RM 覆盖，建议收敛到 ≤250ms |

例外建议：

- **可考虑为功能例外**：15 条加载/运行指示器、4 条流式/思考状态、1 条流式光标、1 条搜索定位高亮。加载指示器是功能性反馈，不应按“微交互 >250ms”一刀切删除；但按 `.agents/rules/ui-design.md:32,149-152`，`prefers-reduced-motion: reduce` 下应关闭非必要动画。因此这些例外必须同时满足“有明确产品理由 + RM 下有静态/停用策略”，并在文档中登记；当前 **9 条无 RM 覆盖**、**5 条仅减速**，在补齐前不满足验收。
- **不建议例外**：`.error-toast` 的 300ms `slideDown`。它与现有 `--motion-*` 系列不一致，且无产品理由应超过 250ms；建议 MOTION-02 直接收敛并补 RM。

### 2.5 依赖样式与运行时注入动效（不计入 359，但影响验收）

| 来源 | 位置 | 动效 | 时长/缓动 | 布局 | reduced-motion | 说明 |
| --- | --- | --- | --- | --- | --- | --- |
| `@xterm/xterm` 6.0.0 CSS（`terminal/index.vue:173` 导入） | `node_modules/@xterm/xterm/css/xterm.css:243` | `.xterm .xterm-scrollable-element > .visible { transition: opacity 100ms linear }` | 100ms / linear | 否（opacity） | 否 | 依赖字面值，不受全局 token 影响 |
| 同上 | `node_modules/@xterm/xterm/css/xterm.css:252` | `.xterm .xterm-scrollable-element > .invisible.fade { transition: opacity 800ms linear }` | 800ms / linear | 否（opacity） | 否 | >250ms；是否实际触发 `.invisible.fade` 需在终端交互中人工核验 |
| `@codemirror/view` 6.43.15 运行时注入 | `node_modules/@codemirror/view/dist/index.js:6953`（默认 `cursorBlinkRate` 在 :9590，应用在 :9667） | `.cm-focused ... .cm-cursorLayer { animation: steps(1) cm-blink 1.2s infinite }` | 1200ms / steps(1) / infinite | 否（opacity） | 否 | 默认光标闪烁；应用侧未设置 `cursorBlinkRate`，也未覆盖 `.cm-blink`；属功能性光标提示，RM 策略需产品确认 |

说明：直接 CSS import 只发现 xterm；CodeMirror 通过 JS 注入样式，已检查其默认 selection 配置；MathJax/Mermaid 等渲染产物未逐一穷举所有 JS 注入样式。以上依赖动效若按项目规则要求 RM，应在应用侧决定覆盖范围，不宜直接改 `node_modules`。

## 3. prefers-reduced-motion 覆盖分析

### 3.1 全局规则

- `src/renderer/src/styles/global/tokens.css:197-208` 定义 `--motion-fast/base/panel/slow/pulse`、`--motion-ease` 与复合 `--transition-fast/normal/slow`；`:221-233` 在 `@media (prefers-reduced-motion: reduce)` 下把 5 个 motion token 和 3 个 transition token 全部重定义为 `1ms`（transition token 为 `all 1ms ease`）。  
  - 结果：所有只使用这些 token 的有效 transition（304 条）及 28 条使用 motion token 的 animation 都在 reduce 下被压到 1ms。
  - 缺口：`--spinner-duration` **未重定义**；字面时长（700/800/900/1000/1600/300ms）不会被 token 影响；`1ms` 仍是过渡/动画，不是 `none`。
- `src/renderer/src/styles/global/tokens.css:235-240` 的 `data-font-size-changing` 规则只用于切换字号时临时 `transition: none !important`，不替代 reduced-motion。
- SCSS mixin `src/renderer/src/styles/scss/_mixins.scss:55-59` 定义了 `reduced-motion`，但全仓库 **没有 `@include reduced-motion` 使用**；各页面当前是手写 `@media` 块。
- SCSS `src/renderer/src/styles/scss/_variables.scss:48-51` 还定义了 `$motion-fast/base/slow/ease` 别名，但仓库中没有 transition/animation 声明引用它们；它们最终仍指向同一组 CSS token（未额外引入时长来源）。

### 3.2 本地规则与 JS 分支

- 本地 `@media (prefers-reduced-motion: reduce)` 块共 **22 个**（另有全局 tokens 1 个、mixin 定义 1 个不算本地实例）。它们覆盖了一批对话框入场动画、底部/悬浮过渡、部分 spinner/element：
  - 动画全关的典型：MessageDialog、AboutDialog、OnboardingDialog、PluginInstallDialog、SearchModal、SkillDetailDialog、UpdateDialog、ImagePreviewDialog、InlineAiDialog、vault modal、wx drawer/modal、chat motion 中的部分消息入场/pop/menu 选择器、clipboard spinner、settings 搜索命中高亮。
  - 只做“减速”的：`AppShell`、`AppTitleBar`、`rail-groups`、`InlineAiDialog`、`activity.css`（详见 §3.3 的“仅减速”表）。
- **3 个渲染层脚本文件**读取 `matchMedia('(prefers-reduced-motion: reduce)')`：`views/dashboard/useDashboardGroups.ts:36`（平滑滚动改 auto）、`views/settings/index.vue:272`（搜索定位滚动改 auto）、`views/settings/state/navigationState.ts:31`（跳过 140ms WAAPI 入场）；`views/settings/state/navigationState.ts:32` 的 `el.animate(...)` 是唯一发现的 WAAPI 动画（140ms）。`useChatMessageList`、`markdown`、`wechat` 及 `settings/state/actionsState` 未做此判断（§3.4）。
- AppInput clear、HoverPopover、WindowControls tooltip、PasswordGenerator 已有少量本地 `transition: none`；但这只是局部。

### 3.3 覆盖矩阵与未覆盖清单

| 对象 | 数量 | 覆盖情况 | 结论 |
| --- | ---: | --- | --- |
| 有效 transition | 304 | 全部由全局 token 降至 1ms；其中 5 条另有本地 `transition: none` | 不断言、不闪烁的目标基本达到，但 `all` 仍会走 1ms 布局；建议改为直接关闭或显式属性 |
| animation 由 motion token 控制时长 | 28 | 全局 token→1ms（其中 4 条 pulse 另有本地 `none`，部分对话框另有本地 `none`） | 可接受，但要注意 1ms infinite 的残余（见下） |
| animation 仅本地 `none` | 3 | 本地规则显式关闭 | 已覆盖 |
| animation 仅本地减速 | 5 | 本地把无限循环放到 1.5–3 倍时间 | **未完全满足**“关闭所有非必要动画”，需决策 |
| animation 完全未覆盖 | 10 | 9 条无限 spinner + 1 条单次错误提示 | **不满足验收** |
| 无效 transition | 9 | 不适用（声明本来就不生效） | 修复后重新评估 |
| 依赖样式（xterm/CodeMirror） | 3 条规则 | 无 reduced 处理 | 需单独决定与验证 |

**完全未覆盖的 10 条 animation：**

| 文件:行 | 选择器 | 时长 | 未覆盖原因 |
| --- | --- | --- | --- |
| src/renderer/src/components/base/Toast/style.module.scss:81 | `.toastSpinner` | 800ms | 使用 `--spinner-duration`（0.8s），全局 reduced 未覆盖该 token |
| src/renderer/src/components/business/ImagePreviewDialog/ImagePreviewDialog.vue:447 | `.preview-spinner` | 800ms | 字面时长，无对应本地 reduced 规则 |
| src/renderer/src/components/electron/UpdateDialog/styles/update-dialog.scss:207 | `.update-spinner` | 800ms | 使用 `--spinner-duration`（0.8s），全局 reduced 未覆盖该 token |
| src/renderer/src/styles/extensions.css:311 | `.ext-spinner` | 800ms | 使用 `--spinner-duration`（0.8s），全局 reduced 未覆盖该 token |
| src/renderer/src/styles/global/layout.css:252 | `.error-toast` | 300ms | 字面 0.3s，无对应本地 reduced 规则 |
| src/renderer/src/views/chat/styles/message-thread.css:243 | `.chat-mini-spinner` | 800ms | 使用 `--spinner-duration`（0.8s），全局 reduced 未覆盖该 token |
| src/renderer/src/views/database/styles/results-editing.css:394 | `.loading-spinner` | 800ms | 使用 `--spinner-duration`（0.8s），全局 reduced 未覆盖该 token |
| src/renderer/src/views/image-hosting/styles/image-hosting.scss:401 | `.mini-spinner` | 700ms | 字面时长，无对应本地 reduced 规则 |
| src/renderer/src/views/image-viewer/index.vue:824 | `.spinner` | 800ms | 字面时长，无对应本地 reduced 规则 |
| src/renderer/src/views/sql-generator/index.vue:627 | `.generate-spinner` | 700ms | 字面时长，无对应本地 reduced 规则 |

**仅减速的 5 条 animation（仍 infinite）：**

| 文件:行 | 选择器 | 原时长 | 本地 reduced 后 |
| --- | --- | --- | --- |
| src/renderer/src/components/business/AppShell/style.module.scss:237 | `.navBadge.running` | 900ms，infinite | 3s，infinite |
| src/renderer/src/components/business/AppTitleBar/style.module.scss:258 | `.attentionPill .attentionDot.spin` | 900ms，infinite | 3s，infinite |
| src/renderer/src/components/business/InlineAiDialog/InlineAiDialog.vue:393 | `.inline-ai-spinner` | 800ms，infinite | 2s，infinite |
| src/renderer/src/styles/activity.css:122 | `.activity-spinner` | 800ms，infinite | 2s，infinite |
| src/renderer/src/views/chat/styles/rail-groups.css:180 | `.session-item .session-dot.is-run` | 900ms，infinite | 3s，infinite |

**仅靠本地 none 才覆盖的 3 条 animation（不在全局 token 覆盖内）：**

| 文件:行 | 选择器 | 时长 | 本地规则 |
| --- | --- | --- | --- |
| src/renderer/src/views/chat/styles/message-content.css:81 | `.chat-message-text .stream-caret` | 900ms | `animation: none` |
| src/renderer/src/views/clipboard/styles/clipboard.scss:71 | `.clipboard-spinner` | 1000ms | `animation: none` |
| src/renderer/src/views/settings/styles/settings-rows.css:51 | `.setting-row.is-search-hit` | 1600ms | `animation: none` |

### 3.4 绕过路径与 JS 动态动效

1. **Spinner token 缺口**：`--spinner-duration` 没有被 reduced 块覆盖，所有 `animation: ... var(--spinner-duration) linear infinite` 在 reduce 下仍然旋转（5 条）。字面 `0.7s/0.8s/0.9s/1s` 的 spinner 同样不受全局 token 影响。
2. **本地规则覆盖不全**：22 个本地块只覆盖部分组件/选择器；`AppShell`/`AppTitleBar`/`rail-groups`/`InlineAiDialog`/`activity` 的 reduced 只是把动画加长，不是关闭。
3. **全局 token 语义是 1ms 而非 none**：开启 reduce 后所有 `transition: var(--transition-*)` 仍有 1ms 过渡；`all` 仍会触发一次布局/重绘。交互结果相同，但“关闭所有非必要过渡”的字面规范（`.agents/rules/ui-design.md:152`）未完全达到，也仍可能产生一帧布局变化。
4. **JS 平滑滚动绕过**：以下 7 处 `behavior: 'smooth'` 未读取 reduced-motion：
   - `src/renderer/src/views/chat/composables/useChatMessageList.ts:103`、`:109`（跳转问题、滚动到底部）
   - `src/renderer/src/views/markdown/useMarkdownWorkspace.ts:336`、`:540`（标题定位、预览锚点）
   - `src/renderer/src/views/settings/state/actionsState.ts:115`、`:133`（新增数据库/脚本类型后滚动）
   - `src/renderer/src/views/wechat-formatter/useWechatFormatter.ts:319`（预览标题定位）
   已加守卫的平滑滚动仅有 `useDashboardGroups.ts:36-37` 与 `settings/index.vue:272,284`。CSS 中没有发现 `scroll-behavior: smooth`；数据库表格的 `scrollIntoView` 使用默认/nearest（非 smooth），不计入。
5. **内联样式 / JS 动态样式**：未发现 `:style` 或 `style.transition`/`style.animation` 字符串写入 transition/animation；动态尺寸（如 `SessionRail.vue:2` 的宽度、`ConnectionSidebar.vue:2`、设置侧栏宽度、`PasswordGeneratorDialog.vue` 的进度宽度、结果表格冻结列 `left`）依赖 CSS 类规则产生过渡，已归入附录中对应行。`requestAnimationFrame` 仅用于滚动节流/视口限制，不是动效时长。
6. **依赖与运行时注入**：xterm 的两个 opacity transition 与 CodeMirror 的 `cm-blink` 动画没有接入应用的 reduced 规则（§2.5）；应用全局 token 对字面值无效，CodeMirror 的 `cursorBlinkRate` 也未设置。
7. **`@media` 内部的过渡**（非 reduced）均已扫描；`prefers-reduced-motion` 的本地块不参与主清单计数，避免把“关闭动画”误计为动效。

## 4. MOTION-02 建议与人工核验项

> 以下仅为决策建议，本次未改任何代码；优先级按“先消除确定缺陷/验收阻断，再收敛大范围风险”排序。

### 4.1 建议优先级

| 优先级 | 建议动作 | 对象/位置 | 验收要点 |
| --- | --- | --- | --- |
| P0 | 修复 9 条无效 transition：不要将复合 `--transition-*` 拼在属性名后；显式属性使用 `--motion-*` 时长或整套使用复合简写 | §2.3 表；如 `dev-tools.css:83`、`template-center.css:47`、`profiles/index.vue:795` 等 | 修复后元素有预期过渡；不引入新的 `all` |
| P0 | 补齐 10 条未覆盖 animation 的 reduced 表现；对 9 条 spinner 与 `error-toast` 明确停用/静态替代；同时处理 `--spinner-duration` 缺口 | §3.3；tokens `221-233`；`slideDown`/`error-toast` | 开启 reduce 后无持续旋转/闪烁，操作可完成且无布局跳变 |
| P0 | 为 5 条“仅减速”动画决定关闭或明确记录为受限例外；不要用“放慢到 2–3s”冒充 reduced | §3.3 表 | 页面在 reduce 下可完成相同操作；无闪烁/跳变 |
| P0 | 收敛 `all` 过渡为显式属性；优先处理用户高频路径和显式布局项 | 168 条 `all`；17 条显式布局（§2.2）；重点：database/redis/sidebar、settings shell、chat context/rail、AppShell sidebar、进度条、tab indicator | 减少无意触发布局；hover 只过渡颜色/背景/阴影等目标属性 |
| P0 | 处理显式布局动画：`width/height/padding/flex-basis` 优先改 transform/opacity 或接受为设计例外；注意 `grid-template-rows` 与 `ui-design.md:104` 的冲突需先评审 | 17 条表；6 条 `grid-template-rows`（含两份 provider-collapse 重复规则） | 布局变化无明显抖动；规范与实现一致（或登记例外） |
| P1 | 为 7 处 JS `scrollTo/scrollIntoView({behavior:'smooth'})` 加 reduced-motion 判断 | §3.4 第 4 条 | 与 dashboard/settings 现有守卫一致；关闭 reduce 后行为保持 |
| P1 | 统一 reduced-motion 写法：让本地规则复用 `_mixins.scss` 的 mixin 或集中为可审计的规则；补齐对话框/菜单/面板遗漏 | `_mixins.scss:55-59`、22 个本地块 | 减少重复规则；新增动效默认有 RM 兜底 |
| P1 | 依赖动效决策：xterm `invisible.fade` 800ms 与 CodeMirror 光标闪烁；如需遵守项目规范，在应用侧配置/覆盖并人工核验 | §2.5 | 终端/编辑器在 reduce 下可用；不破坏终端滚动/编辑器光标 |
| P2 | 清理 token 语义：`--transition-slow` 300ms 当前未用；`--transition-*` 的 `all` 语义易误用；建议补充“时长 vs 完整简写”的使用约束或 lint 规则 | `tokens.css:197-214` | 新代码不再出现“属性名 + 复合 token”的无效写法 |
| P2 | 登记例外：搜索定位高亮 1.6s、功能性 spinner/状态指示器；如保留需写明产品理由与 RM 策略 | §2.4、§2.5 | 审计清单所有 >250ms 均有结论（例外或收敛） |
| P2 | 建议新增静态守卫/CI 检查（非本次范围）：禁止 `属性+var(--transition-*)`；提示 >250ms 字面时长与未登记例外；新增动效默认检查 RM 覆盖 | 本次 §5 扫描脚本可作为起点 | 防止审计结果回退 |

### 4.2 需人工核验项

1. 在操作系统开启“减少动态效果”时逐项开关应用，重点验证上述 10 条未覆盖 animation、5 条仅减速 animation、9 条无效 transition 的目标元素、以及 `error-toast`。
2. 验证 9 条无效声明在修复前后 DevTools 的 Computed 面板中确实没有过渡/是否正确生效。
3. 验证 `<Transition mode="out-in">`（`App.vue` 路由、`MessageList` dot-swap 等）在 reduced 下没有空白闪烁或重复挂载。
4. 验证显式布局过渡的页面：chat 上下文面板/rail 展开、settings 侧栏与 provider collapse、AppShell sidebar、database/redis 侧栏与拖拽把手、进度条和 tab indicator；确认收敛后无跳变。
5. 检查 CodeMirror 编辑器（SQL 编辑器、Markdown 编辑器）光标闪烁与 xterm 终端滚动隐藏层在 reduce 下的实际表现及是否需要处理；检查 `@codemirror/view` 默认 `cursorBlinkRate` 是否会在真实使用中造成持续动画。
6. 触发 7 处 JS 平滑滚动（聊天问题跳转/滚到底部、Markdown 标题与预览锚点、设置新增项滚动、微信排版预览定位），确认 reduce 下直接跳转。
7. 逐条核对“触发”列中的静态推断（尤其是 `all` 过渡与 CSS Modules/多选择器分组），确认实际入口与产品意图一致。

## 5. 复现口径与命令

以下命令在仓库根目录执行。主计数为 **359 条声明 / 350 有效 / 9 无效**；其中 `prefers-reduced-motion`、依赖样式和 JS 动效为另行清单。§5.1 的 grep 仅用于定位（会包含 `transition: none`、多行与子属性，结果不是最终计数），准确计数以 §5.2 脚本为准。

### 5.1 快速复核命令

```bash
# 1) 范围文件数与含 motion 声明的文件
find src/renderer -type f \( -name '*.css' -o -name '*.scss' -o -name '*.vue' \) | wc -l
grep -rnE '^\s*(transition|animation)\s*:' src/renderer --include='*.css' --include='*.scss' --include='*.vue' | wc -l

# 2) reduced-motion 全局/本地规则及 TS 分支
grep -rnE 'prefers-reduced-motion' src/renderer/src --include='*.css' --include='*.scss' --include='*.vue' --include='*.ts'
grep -rnE 'prefers-reduced-motion|scrollTo\(|scrollIntoView\(' src/renderer/src --include='*.ts' --include='*.vue' | grep -E 'smooth|matchMedia|reduceMotion'

# 3) Vue Transition 与依赖样式
grep -rnE '<Transition|<TransitionGroup' src/renderer/src --include='*.vue'
grep -nE 'transition|animation' node_modules/@xterm/xterm/css/xterm.css
grep -nE 'animation:|cursorBlinkRate' node_modules/@codemirror/view/dist/index.js | head -20
```

### 5.2 统计脚本（逐条解析 + token 展开 + 无效声明检测）

```bash
python3 - <<'PY'
import glob, re, collections
TOKENS = {'--motion-fast':'120ms','--motion-base':'160ms','--motion-panel':'180ms','--motion-slow':'220ms',
          '--motion-pulse':'1400ms','--spinner-duration':'0.8s','--transition-fast':'all 0.15s ease',
          '--transition-normal':'all 0.2s ease','--transition-slow':'all 0.3s ease'}
TIME = re.compile(r'^\d*\.?\d+(?:ms|s)$')
EASE = re.compile(r'cubic-bezier\([^)]*\)|steps\([^)]*\)|ease-in-out|ease-in|ease-out|linear|ease\b')
def resolve(v, depth=0):
    if depth > 5 or 'var(' not in v: return v
    def sub(m):
        val = TOKENS.get(m.group(1))
        if val is None: val = m.group(2).strip() if m.group(2) else None
        return resolve(val, depth + 1) if val is not None else m.group(0)
    return re.sub(r'var\(\s*(--[\w-]+)\s*(?:,\s*([^()]*(?:\([^()]*\)[^()]*)*))?\)', sub, v)
def split_top(v):
    out, d, b = [], 0, ''
    for ch in v:
        if ch == '(': d += 1
        elif ch == ')': d -= 1
        if ch == ',' and d == 0: out.append(b.strip()); b = ''
        else: b += ch
    return out + ([b.strip()] if b.strip() else [])
rows = []
for f in sorted(glob.glob('src/renderer/**/*', recursive=True)):
    if not f.endswith(('.css', '.scss', '.vue')): continue
    s = open(f, encoding='utf-8').read()
    if f.endswith('.vue'):
        s = re.sub(r'<(script|template)[\s\S]*?</\1>', lambda m: re.sub(r'[^\n]', ' ', m.group(0)), s)
        s = re.sub(r'<style[^>]*>', lambda m: ' ' * len(m.group(0)), s)
    s = re.sub(r'/\*.*?\*/', lambda m: re.sub(r'[^\n]', ' ', m.group(0)), s, flags=re.S)
    stack, buf, line, decl_line, i = [], [], 1, 1, 0
    while i < len(s):
        c = s[i]
        if c == '\n': line += 1
        if c == '{':
            pre = re.sub(r'\s+', ' ', ''.join(buf)).strip(); buf = []
            stack.append(('at' if pre.startswith('@') else 'rule', pre))
        elif c == '}':
            buf = []; stack and stack.pop()
        elif c == ';':
            decl = re.sub(r'\s+', ' ', ''.join(buf)).strip(); buf = []
            m = re.match(r'([-\w]+)\s*:\s*(.*)$', decl)
            if m and m.group(1) in ('transition', 'animation'):
                raw = m.group(2).strip()
                if raw not in ('none', 'none !important'):
                    rules = [x[1] for x in stack if x[0] == 'rule']
                    rows.append((f, decl_line, m.group(1), raw, rules[-1] if rules else ''))
        else:
            if not ''.join(buf).strip() and c.strip(): decl_line = line
            buf.append(c)
        i += 1
valid, invalid = [], []
for f, ln, prop, raw, sel in rows:
    val = resolve(raw)
    if prop == 'transition':
        durs, ok = [], True
        for seg in split_top(val):
            toks = seg.split(); before = toks[:next((i for i, t in enumerate(toks) if TIME.match(t)), len(toks))]
            if len([t for t in before if not EASE.fullmatch(t)]) > 1: ok = False
            durs += [t for t in toks if TIME.match(t)]
    else:
        ok, durs = True, [t for t in val.split() if TIME.match(t)]
    (valid if ok else invalid).append((f, ln, prop, sel, val, durs))
def ms(t): return int(round(float(t[:-2]) if t.endswith('ms') else float(t[:-1]) * 1000))
print('files:', len([f for f in glob.glob('src/renderer/**/*', recursive=True) if f.endswith(('.css','.scss','.vue'))]))
print('declared:', len(rows), 'valid:', len(valid), 'invalid:', len(invalid))
print('valid types:', dict(collections.Counter(r[2] for r in valid)))
print('max-duration:', dict(sorted(collections.Counter(max((ms(t) for t in r[5]), default=0) for r in valid).items())))
for f, ln, prop, sel, val, durs in invalid:
    print('INVALID', f'{f}:{ln}', prop, '|', val, '|', sel)
print('VALID TSV: file:line | prop | selector | raw | resolved')
for f, ln, prop, sel, val, durs in valid:
    print(f'{f}:{ln} | {prop} | {sel} | {raw} | {val}')
PY
```

脚本输出应与 §0/§2 一致：`files: 297`、`declared: 359 valid: 350 invalid: 9`、`valid types: {transition: 304, animation: 46}`、`max-duration` 分布与 §2.1 表一致；`INVALID` 9 行即 §2.3 表。摘要取每条声明的最大时长；附录另外保留每段属性各自的时长。触发场景、`keyframes → 属性`、本地 RM 分类为在解析结果上追加的选择器/关键帧规则，不改变上述计数。

## 6. 已有动效相关测试、文档与约定

- 任务要求来源：`docs/engineering-execution-plan.md:349-354`（MOTION-01/02 清点、≤250ms、布局用 transform/opacity、保留并补齐 reduced-motion、清单无未知项、>250ms 需产品理由）。
- 演进路线背景：`docs/engineering-evolution.md:29`（已确认全局 tokens/mixin 与多处 reduced-motion 已有基础，仍发现 0.3s `slideDown`）、`:134-140`（E-P1-4：常规交互动效 ≤250ms、布局移动优先 transform/opacity、0.3s `slideDown` 供核对）。
- 设计规范：`.agents/rules/ui-design.md:27`（`--motion-*` 与复合 token）、`:32`（动画必须尊重 reduced-motion）、`:104`（可折叠卡片使用 `grid-template-rows` 展开）、`:149-152`（统一 token、150–250ms、reduced 下关闭所有非必要过渡与动画）。
- 现有全局实现/可保留基础：`src/renderer/src/styles/global/tokens.css:197-233`（token + global reduce override）、`src/renderer/src/styles/scss/_mixins.scss:55-59`（未使用的 reduced-motion mixin）、22 个本地 reduced 块、`views/dashboard/useDashboardGroups.ts:36-37`、`views/settings/index.vue:272,284`、`views/settings/state/navigationState.ts:31-32`。
- 测试：本次在 `tests/` 与 `src/**/*.spec.ts` 中搜索 `prefers-reduced-motion|MOTION-0|transition|animation`，**未发现覆盖动效或 reduced-motion 的断言测试**（`AppSelect.spec.ts` 仅 stub `requestAnimationFrame` 供交互测试，不验证动效）。因此本审计不新增测试，也没有可引用的既有 reduced-motion 回归结果；MOTION-02 需要补人工/自动化验收。

## 附录 A：有效 transition 清单（304 条）

- 路径为仓库相对路径（以 `src/renderer/src/` 开头）；选择器保留源码中的写法（含 `:global()`）。
- 列含义：`触发` 为静态推断；`过渡属性` 为各逗号分段的属性名；`时长` 为各分段时长去重（摘要按最大值统计）；`缓动` 中 `motion-ease` 表示 `cubic-bezier(0.2, 0, 0, 1)`，`ease（默认）` 表示未显式指定；`布局` 中 `是（all，潜在）` 表示过渡到任意变化属性都可能牵连布局；`reduced-motion` 中 `全局 token→1ms` 指 tokens.css reduce 块，`本地 none` 指本地 @media 块显式 `transition: none`。
- 9 条无效 transition 已在 §2.3 单列，不重复放入本表。

| 文件:行 | 选择器 | 触发（静态推断） | 过渡属性 | 时长 | 缓动 | 布局 | reduced-motion |
| --- | --- | --- | --- | --- | --- | --- | --- |
| src/renderer/src/components/base/AppColorPicker/style.module.scss:13 | `.appColorTrigger` | 状态/主题切换（静态推断） | `border-color, box-shadow` | 160ms | ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/components/base/AppDateTimePicker/style.module.scss:21 | `.trigger` | 交互状态/主题切换（hover/focus/激活等） | `border-color, box-shadow` | 160ms | ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/components/base/AppDateTimePicker/style.module.scss:306 | `:global(.date-picker-pop-enter-active), :global(.date-picker-pop-leave-active)` | Vue Transition 进入/离开 | `opacity, transform` | 120ms | ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/components/base/AppInput/style.module.scss:70 | `.appInputClear` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms；本地 none） |
| src/renderer/src/components/base/AppSelect/style.module.scss:75 | `.appSelectTrigger` | 状态/主题切换（静态推断） | `border-color, box-shadow` | 160ms | ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/components/base/AppSelect/style.module.scss:138 | `.appSelectChevron` | 状态/主题切换（静态推断） | `transform` | 160ms | ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/components/base/CopyButton/style.module.scss:19 | `.copyButton` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/components/base/HoverPopover/style.module.scss:52 | `:global(.hover-popover-enter-active), :global(.hover-popover-leave-active)` | Vue Transition 进入/离开 | `opacity, transform` | 160ms | ease | 否 | 是（全局 token→1ms；本地 none） |
| src/renderer/src/components/base/TabBar/style.module.scss:49 | `.tabBarItem` | 交互状态/主题切换（hover/focus/激活等） | `color, background` | 120ms | motion-ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/components/base/TabBar/style.module.scss:77 | `.tabBarIndicator` | 交互状态/主题切换（hover/focus/激活等） | `transform, width, opacity` | 160ms / 120ms | motion-ease | 是（width） | 是（全局 token→1ms） |
| src/renderer/src/components/base/Toast/style.module.scss:100 | `:global(.toast-enter-active), :global(.toast-leave-active)` | Vue Transition 进入/离开 | `opacity, transform` | 220ms | motion-ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/components/business/AboutDialog/AboutDialog.vue:189 | `.about-close` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/components/business/AppShell/style.module.scss:38 | `.appSidebar` | 状态/主题切换（静态推断） | `width` | 220ms | motion-ease | 是（width） | 是（全局 token→1ms） |
| src/renderer/src/components/business/AppShell/style.module.scss:107 | `.navSectionTitle` | 状态/主题切换（静态推断） | `opacity, max-height, padding` | 120ms | motion-ease | 是（max-height, padding） | 是（全局 token→1ms） |
| src/renderer/src/components/business/AppShell/style.module.scss:127 | `.navItem` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/components/business/AppShell/style.module.scss:172 | `.navPin` | 状态/主题切换（静态推断） | `opacity, color, background` | 120ms | motion-ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/components/business/AppShell/style.module.scss:287 | `.navLabel` | 状态/主题切换（静态推断） | `opacity, transform, max-width` | 120ms | motion-ease | 是（max-width） | 是（全局 token→1ms） |
| src/renderer/src/components/business/AppTitleBar/style.module.scss:41 | `.titlebarTool` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/components/business/AppTitleBar/style.module.scss:65 | `.titlebarCollapseIcon` | 状态/主题切换（静态推断） | `transform` | 220ms | ease（默认） | 否 | 是（全局 token→1ms） |
| src/renderer/src/components/business/AppTitleBar/style.module.scss:100 | `.menuTrigger` | 交互状态/主题切换（hover/focus/激活等） | `background, color` | 160ms | ease（默认） | 否 | 是（全局 token→1ms） |
| src/renderer/src/components/business/AppTitleBar/style.module.scss:135 | `:global(.menu-pop-enter-active), :global(.menu-pop-leave-active)` | Vue Transition 进入/离开 | `opacity, transform` | 120ms | motion-ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/components/business/AppTitleBar/style.module.scss:172 | `.menuOption` | 交互状态/主题切换（hover/focus/激活等） | `background, color` | 120ms | ease（默认） | 否 | 是（全局 token→1ms） |
| src/renderer/src/components/business/AppTitleBar/style.module.scss:221 | `.attentionPill` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/components/business/FileExplorer/styles/file-explorer.scss:206 | `.breadcrumb-item` | 状态/主题切换（静态推断） | `background` | 160ms | ease（默认） | 否 | 是（全局 token→1ms） |
| src/renderer/src/components/business/FileExplorer/styles/file-explorer.scss:240 | `.file-search` | 状态/主题切换（静态推断） | `border-color` | 160ms | ease（默认） | 否 | 是（全局 token→1ms） |
| src/renderer/src/components/business/FileExplorer/styles/file-explorer.scss:348 | `.file-item` | 状态/主题切换（静态推断） | `background` | 160ms | ease（默认） | 否 | 是（全局 token→1ms） |
| src/renderer/src/components/business/FileExplorer/styles/file-explorer.scss:563 | `.context-menu-item` | 状态/主题切换（静态推断） | `background` | 160ms | ease（默认） | 否 | 是（全局 token→1ms） |
| src/renderer/src/components/business/ImagePreviewDialog/ImagePreviewDialog.vue:308 | `.preview-stage img` | 状态/主题切换（静态推断） | `opacity` | 120ms | motion-ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/components/business/ImagePreviewDialog/ImagePreviewDialog.vue:331 | `.preview-close` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/components/business/ImagePreviewDialog/ImagePreviewDialog.vue:393 | `.preview-tool` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/components/business/InlineAiDialog/InlineAiDialog.vue:300 | `.inline-ai-chip` | 状态/主题切换（静态推断） | `background, border-color, color` | 120ms | motion-ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/components/business/OnboardingDialog/OnboardingDialog.vue:331 | `.onboard-close` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/components/business/OnboardingDialog/OnboardingDialog.vue:395 | `.onboard-card` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/components/business/OnboardingDialog/OnboardingDialog.vue:493 | `.onboard-local-item` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/components/business/OnboardingDialog/OnboardingDialog.vue:553 | `.onboard-chip` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/components/business/PluginInstallDialog/PluginInstallDialog.vue:545 | `.plugin-dialog-close` | 状态/主题切换（静态推断） | `background, color` | 120ms | ease（默认） | 否 | 是（全局 token→1ms） |
| src/renderer/src/components/business/PluginInstallDialog/PluginInstallDialog.vue:580 | `.plugin-dialog-input` | 状态/主题切换（静态推断） | `border-color, box-shadow` | 160ms | ease（默认） | 否 | 是（全局 token→1ms） |
| src/renderer/src/components/business/PluginInstallDialog/PluginInstallDialog.vue:619 | `.plugin-guide-toggle` | 状态/主题切换（静态推断） | `color` | 120ms | ease（默认） | 否 | 是（全局 token→1ms） |
| src/renderer/src/components/business/PluginInstallDialog/PluginInstallDialog.vue:629 | `.plugin-guide-chevron` | 状态/主题切换（静态推断） | `transform` | 180ms | ease（默认） | 否 | 是（全局 token→1ms） |
| src/renderer/src/components/business/PluginInstallDialog/PluginInstallDialog.vue:652 | `.plugin-source-trigger` | 状态/主题切换（静态推断） | `background, border-color, color` | 120ms | ease（默认） | 否 | 是（全局 token→1ms） |
| src/renderer/src/components/business/PluginInstallDialog/PluginInstallDialog.vue:676 | `.plugin-source-caret` | 状态/主题切换（静态推断） | `transform` | 180ms | ease（默认） | 否 | 是（全局 token→1ms） |
| src/renderer/src/components/business/PluginInstallDialog/PluginInstallDialog.vue:701 | `.plugin-source-option` | 状态/主题切换（静态推断） | `background` | 120ms | ease（默认） | 否 | 是（全局 token→1ms） |
| src/renderer/src/components/business/PluginInstallDialog/PluginInstallDialog.vue:782 | `.plugin-guide-example` | 状态/主题切换（静态推断） | `background` | 120ms | ease（默认） | 否 | 是（全局 token→1ms） |
| src/renderer/src/components/business/PluginInstallDialog/PluginInstallDialog.vue:885 | `.plugin-source-pop-enter-active, .plugin-source-pop-leave-active` | Vue Transition 进入/离开 | `opacity, transform` | 160ms | ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/components/business/RecipeStepsEditor/RecipeStepsEditor.vue:218 | `.recipe-step-btn` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/components/business/SearchModal/styles/search-modal.scss:153 | `.search-category` | 交互状态/主题切换（hover/focus/激活等） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/components/business/SearchModal/styles/search-modal.scss:331 | `.recent-tool-item` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/components/business/SearchModal/styles/search-modal.scss:400 | `.search-result-item` | 交互状态/主题切换（hover/focus/激活等） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/components/business/SendToMenu/SendToMenu.vue:149 | `.send-to-option` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/components/business/SettingModelPicker/SettingModelPicker.vue:324 | `.setting-combo-chevron` | 状态/主题切换（静态推断） | `transform` | 160ms | ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/components/business/SkillDetailDialog/SkillDetailDialog.vue:233 | `.skill-dialog-close` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/components/electron/NotificationCenter/NotificationCenter.vue:189 | `.titlebar-tool` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/components/electron/NotificationCenter/NotificationCenter.vue:334 | `.notify-item.clickable` | 状态/主题切换（静态推断） | `background` | 120ms | motion-ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/components/electron/NotificationCenter/NotificationCenter.vue:411 | `.notify-pop-enter-active, .notify-pop-leave-active` | Vue Transition 进入/离开 | `opacity, transform` | 120ms | motion-ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/components/electron/UpdateDialog/styles/update-dialog.scss:99 | `.update-close` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/components/electron/UpdateDialog/styles/update-dialog.scss:129 | `.update-tab` | 状态/主题切换（静态推断） | `color` | 120ms | motion-ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/components/electron/UpdateDialog/styles/update-dialog.scss:141 | `.update-tab::after` | 状态/主题切换（静态推断） | `background` | 120ms | motion-ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/components/electron/UpdateDialog/styles/update-dialog.scss:280 | `.update-chevron` | 状态/主题切换（静态推断） | `transform` | 120ms | motion-ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/components/electron/UpdateDialog/styles/update-dialog.scss:290 | `.update-history-collapse` | 状态/主题切换（静态推断） | `grid-template-rows` | 180ms | motion-ease | 是（grid-template-rows） | 是（全局 token→1ms） |
| src/renderer/src/components/electron/UpdateDialog/styles/update-dialog.scss:553 | `.update-progress-bar` | 状态/主题切换（静态推断） | `width` | 220ms | ease | 是（width） | 是（全局 token→1ms） |
| src/renderer/src/components/electron/WindowControls/WindowControls.vue:126 | `.window-control` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/components/electron/WindowControls/WindowControls.vue:167 | `.window-control-tip` | 状态/主题切换（静态推断） | `opacity, transform, visibility` | 120ms | ease / linear | 否 | 是（全局 token→1ms；本地 none） |
| src/renderer/src/components/layout/PageLayout/style.module.scss:105 | `.paneAction` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/components/layout/SplitHandle/style.module.scss:28 | `.splitHandle::before` | 状态/主题切换（静态推断） | `background, box-shadow` | 160ms | ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/components/layout/SplitPicker/style.module.scss:19 | `.splitTrigger` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/components/layout/SplitPicker/style.module.scss:135 | `.splitMenuItem` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/components/layout/SplitPicker/style.module.scss:187 | `.splitMenuClose` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/components/layout/SplitPicker/style.module.scss:197 | `:global(.split-menu-pop-enter-active), :global(.split-menu-pop-leave-active)` | Vue Transition 进入/离开 | `opacity, transform` | 120ms | motion-ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/styles/activity.css:30 | `.activity-filter` | 状态/主题切换（静态推断） | `border-color, background, color` | 120ms | motion-ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/styles/dev-tools.css:494 | `.codec-chain-remove` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/styles/dev-tools.css:568 | `.http-saved-request` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/styles/extensions.css:114 | `.ext-install-caret` | 状态/主题切换（静态推断） | `transform` | 180ms | ease（默认） | 否 | 是（全局 token→1ms） |
| src/renderer/src/styles/extensions.css:151 | `.ext-install-option` | 状态/主题切换（静态推断） | `background, color` | 120ms | ease（默认） | 否 | 是（全局 token→1ms） |
| src/renderer/src/styles/extensions.css:185 | `.ext-install-pop-enter-active, .ext-install-pop-leave-active` | Vue Transition 进入/离开 | `opacity, transform` | 120ms | ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/styles/extensions.css:237 | `.ext-search input` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/styles/extensions.css:267 | `.ext-tab` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/styles/extensions.css:385 | `.ext-sandbox-action` | 状态/主题切换（静态推断） | `background` | 120ms | ease（默认） | 否 | 是（全局 token→1ms） |
| src/renderer/src/styles/extensions.css:514 | `.ext-card` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/styles/global/controls.css:18 | `.btn` | 交互状态/主题切换（hover/focus/激活等） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/styles/global/controls.css:116 | `.btn-icon` | 交互状态/主题切换（hover/focus/激活等） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/styles/global/controls.css:179 | `.toolbar-link` | 交互状态/主题切换（hover/focus/激活等） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/styles/global/controls.css:225 | `.input-field, .text-field` | 交互状态/主题切换（hover/focus/激活等） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/styles/global/controls.css:291 | `.app-textarea` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/styles/global/controls.css:313 | `select, .select-field` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/styles/global/controls.css:348 | `.switch` | 交互状态/主题切换（hover/focus/激活等） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/styles/global/controls.css:360 | `.switch::before` | 交互状态/主题切换（hover/focus/激活等） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/styles/global/controls.css:403 | `input[type='checkbox']:not(.switch)` | 交互状态/主题切换（hover/focus/激活等） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/styles/global/controls.css:459 | `input[type='radio']` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/styles/global/controls.css:534 | `.radio-option-pill` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/styles/global/layout.css:99 | `.help-caret` | 状态/主题切换（静态推断） | `transform` | 120ms | motion-ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/styles/global/layout.css:198 | `.segmented-item` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/styles/main.css:66 | `.back-link` | 状态/主题切换（静态推断） | `opacity` | 220ms | ease（默认） | 否 | 是（全局 token→1ms） |
| src/renderer/src/styles/markdown.css:26 | `.md-preview-scroll` | 状态/主题切换（静态推断） | `background` | 220ms | ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/styles/password.css:289 | `.strength-fill` | 状态/主题切换（静态推断） | `width, background-color` | 220ms | ease | 是（width） | 是（全局 token→1ms） |
| src/renderer/src/views/chat/components/ChatApprovalCard.vue:318 | `.approval-toggle-chevron` | 状态/主题切换（静态推断） | `transform` | 120ms | motion-ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/chat/components/MemoryPanel.vue:302 | `.memory-segment-btn` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/chat/components/MemoryPanel.vue:368 | `.memory-auto` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/chat/components/MemoryPanel.vue:381 | `.memory-auto-dot` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/chat/components/MemoryPanel.vue:484 | `.memory-entry` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/chat/components/MemoryPanel.vue:542 | `.memory-entry-delete` | 状态/主题切换（静态推断） | `opacity` | 120ms | motion-ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/agent-panels.css:31 | `.run-changes-btn` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/agent-panels.css:220 | `.agent-summary` | 状态/主题切换（静态推断） | `opacity` | 120ms | motion-ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/agent-panels.css:284 | `.agent-summary-chevron` | 状态/主题切换（静态推断） | `transform` | 120ms | motion-ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/composer.css:32 | `.stat-chip` | 状态/主题切换（静态推断） | `color` | 120ms | motion-ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/composer.css:75 | `.stat-ring .ring-value` | 状态/主题切换（静态推断） | `stroke-dasharray` | 160ms | motion-ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/composer.css:170 | `.composer` | 状态/主题切换（静态推断） | `border-color, box-shadow` | 120ms | ease（默认） | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/composer.css:221 | `.composer-edit-cancel` | 状态/主题切换（静态推断） | `border-color, color` | 120ms | motion-ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/composer.css:316 | `.composer-workspace-pick` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/composer.css:401 | `.attachment-thumb` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/composer.css:515 | `.composer-icon-btn` | 状态/主题切换（静态推断） | `background, color` | 120ms | ease（默认） | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/composer.css:617 | `.model-chip` | 状态/主题切换（静态推断） | `background` | 120ms | ease（默认） | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/composer.css:641 | `.model-chip .chevron` | 状态/主题切换（静态推断） | `transform` | 120ms | motion-ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/composer.css:817 | `.send-circle` | 状态/主题切换（静态推断） | `background, opacity` | 120ms | ease（默认） | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/context-panel.css:12 | `.context-resize-handle` | 拖拽调整尺寸 | `flex-basis, width, opacity` | 180ms / 120ms | motion-ease | 是（flex-basis, width） | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/context-panel.css:33 | `.context-resize-handle::before` | 拖拽调整尺寸 | `background` | 120ms | motion-ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/context-panel.css:52 | `.context-panel` | 状态/主题切换（静态推断） | `width, min-width, border-left-width, border-color` | 180ms / 120ms | motion-ease | 是（border-left-width, min-width, width） | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/context-panel.css:466 | `.ctx-memory` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/context-panel.css:577 | `.ctx-file, .ctx-web, .ctx-source` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/context-panel.css:694 | `.context-scrim` | 状态/主题切换（静态推断） | `opacity` | 180ms | motion-ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/context-panel.css:711 | `.context-panel` | 状态/主题切换（静态推断） | `translate, opacity` | 180ms | motion-ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/context-panel.css:782 | `.workspace-dialog-close` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/context-panel.css:855 | `.workspace-icon-option` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/context-panel.css:891 | `.workspace-color-option` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/context-panel.css:962 | `.branch-option` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/header-tabs.css:14 | `.header-icon-btn` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/header-tabs.css:43 | `.chat-view-tab` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/header-tabs.css:147 | `.starter-grid button` | 状态/主题切换（静态推断） | `border-color, box-shadow, transform` | 120ms | motion-ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/layout-rail.css:31 | `.rail-icon-btn` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/layout-rail.css:69 | `.rail-new` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/layout-rail.css:107 | `.rail-nav-item` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/layout-rail.css:115 | `.rail-nav-item svg` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/layout-rail.css:193 | `.rail-search` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/layout-rail.css:249 | `.session-item` | 状态/主题切换（静态推断） | `background` | 120ms | ease（默认） | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/layout-rail.css:339 | `.chat-session-actions` | 状态/主题切换（静态推断） | `opacity` | 120ms | ease（默认） | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/layout-rail.css:356 | `.session-more` | 状态/主题切换（静态推断） | `background` | 120ms | ease（默认） | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/layout-rail.css:391 | `.session-menu button` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/message-content.css:35 | `.message-image` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/message-content.css:211 | `.chat-copy-btn` | 状态/主题切换（静态推断） | `opacity, background, color` | 120ms | ease（默认） | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/message-content.css:239 | `.user-message-actions` | 状态/主题切换（静态推断） | `opacity` | 120ms | motion-ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/message-content.css:269 | `.message-action-btn` | 状态/主题切换（静态推断） | `color, background` | 120ms | motion-ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/message-thread.css:152 | `.is-motion .step-reveal, .is-motion .plan-reveal, .is-motion .reflection-reveal, .is-motion .approval-reveal` | 状态/主题切换（静态推断） | `grid-template-rows, opacity` | 180ms | motion-ease | 是（grid-template-rows） | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/message-thread.css:281 | `.agent-step-name` | 状态/主题切换（静态推断） | `color` | 120ms | ease（默认） | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/message-thread.css:375 | `.agent-step-chevron` | 状态/主题切换（静态推断） | `transform` | 160ms | motion-ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/message-thread.css:515 | `.approval-history` | 状态/主题切换（静态推断） | `opacity` | 120ms | motion-ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/message-thread.css:581 | `.approval-history-chevron` | 状态/主题切换（静态推断） | `transform` | 120ms | motion-ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/message-thread.css:640 | `.dock-slide-enter-active, .dock-slide-leave-active` | Vue Transition 进入/离开 | `opacity, transform` | 120ms | motion-ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/message-thread.css:653 | `.approval-item-enter-active, .approval-item-leave-active` | Vue Transition 进入/离开 | `opacity, grid-template-rows` | 120ms | motion-ease | 是（grid-template-rows） | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/message-thread.css:666 | `.dot-swap-enter-active, .dot-swap-leave-active` | Vue Transition 进入/离开 | `opacity, scale` | 120ms | motion-ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/messages-shell.css:111 | `.question-mark::before` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/messages-shell.css:163 | `.scroll-latest` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/messages-shell.css:202 | `.messages-more` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/motion.css:71 | `.pop-fade-enter-active, .pop-fade-leave-active` | Vue Transition 进入/离开 | `opacity, translate` | 120ms | motion-ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/rail-groups.css:17 | `.rail-group-head` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/rail-groups.css:62 | `.rail-group-meta` | 状态/主题切换（静态推断） | `opacity` | 120ms | ease（默认） | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/rail-groups.css:90 | `.rail-group-action` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/rail-groups.css:132 | `.rail-group-body` | 状态/主题切换（静态推断） | `grid-template-rows, opacity` | 180ms | motion-ease | 是（grid-template-rows） | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/rail-groups.css:154 | `.session-dot` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/rail-groups.css:222 | `.rail-more` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/rail-groups.css:262 | `.rail-more-menu button` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/rail-groups.css:283 | `.rail-restore` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/run-trace.scss:49 | `.runs-chip` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/run-trace.scss:163 | `.run-item` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/thought-chain.css:7 | `.thought-chain` | 状态/主题切换（静态推断） | `border-color` | 120ms | motion-ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/thought-chain.css:106 | `.thought-chain-chevron` | 状态/主题切换（静态推断） | `transform` | 120ms | motion-ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/thought-chain.css:209 | `.steps-more` | 状态/主题切换（静态推断） | `color, border-color` | 120ms | motion-ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/thought-chain.css:221 | `.steps-more-chevron` | 状态/主题切换（静态推断） | `transform` | 120ms | motion-ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/workspace-card.css:217 | `.result-link` | 状态/主题切换（静态推断） | `background` | 120ms | ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/workspace-card.css:292 | `.result-guide` | 状态/主题切换（静态推断） | `background, border-color` | 120ms | ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/clipboard/styles/clipboard.scss:132 | `.clipboard-item` | 状态/主题切换（静态推断） | `border-color, background` | 160ms | ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/clipboard/styles/clipboard.scss:237 | `.clipboard-actions` | 状态/主题切换（静态推断） | `opacity` | 160ms | ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/clipboard/styles/clipboard.scss:257 | `.clipboard-actions button` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/clipboard/styles/clipboard.scss:359 | `.snippet-card` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/clipboard/styles/clipboard.scss:397 | `.snippet-actions` | 状态/主题切换（静态推断） | `opacity` | 160ms | ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/clipboard/styles/clipboard.scss:417 | `.snippet-actions button` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/cron/styles/cron.scss:158 | `.specific-item` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/dashboard/styles/dashboard.scss:70 | `.dash-search` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/dashboard/styles/dashboard.scss:222 | `.hero-ask` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/dashboard/styles/dashboard.scss:265 | `.hero-ask-send` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/dashboard/styles/dashboard.scss:304 | `.hero-ask-chip` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/dashboard/styles/dashboard.scss:336 | `.hero-stat` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/dashboard/styles/dashboard.scss:424 | `.hero-continue` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/dashboard/styles/dashboard.scss:454 | `.hero-continue-arrow` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/dashboard/styles/dashboard.scss:468 | `.pick-arrow` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/dashboard/styles/dashboard.scss:536 | `.pick-card` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/dashboard/styles/dashboard.scss:634 | `.recent-card` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/dashboard/styles/dashboard.scss:803 | `.group-chip` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/dashboard/styles/dashboard.scss:885 | `.tool-card` | 交互状态/主题切换（hover/focus/激活等） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/dashboard/styles/dashboard.scss:905 | `.tool-icon` | 交互状态/主题切换（hover/focus/激活等） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/database/components/ConnectionEnginePicker.vue:230 | `.conn-picker-nav-item` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/database/components/ConnectionEnginePicker.vue:273 | `.conn-engine-card` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/database/styles/advanced-inspect.css:130 | `.folder-chip` | 状态/主题切换（静态推断） | `all` | 200ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/database/styles/advanced-ops.css:362 | `.backup-task` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/database/styles/connection-form.css:26 | `.conn-form-tab` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/database/styles/connection-form.css:125 | `.conn-type-button` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/database/styles/info.css:23 | `.info-panel-resize-handle` | 拖拽调整尺寸 | `background` | 220ms | ease（默认） | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/database/styles/info.css:119 | `.info-category-item` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/database/styles/menus.css:25 | `.menu-item` | 交互状态/主题切换（hover/focus/激活等） | `all` | 200ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/database/styles/page.css:25 | `.shortcut-item` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/database/styles/page.css:96 | `.header-ops-item` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/database/styles/query.css:130 | `.result-tab` | 状态/主题切换（静态推断） | `all` | 200ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/database/styles/query.css:200 | `.toolbar-btn` | 交互状态/主题切换（hover/focus/激活等） | `all` | 200ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/database/styles/query.css:294 | `.th-sort-btn` | 状态/主题切换（静态推断） | `all` | 200ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/database/styles/query.css:324 | `.th-filter-badge` | 状态/主题切换（静态推断） | `all` | 200ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/database/styles/query.css:347 | `.th-actions` | 状态/主题切换（静态推断） | `all` | 200ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/database/styles/results-editing.css:22 | `.editable-table tbody tr` | 状态/主题切换（静态推断） | `background` | 120ms | ease（默认） | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/database/styles/results-editing.css:94 | `.cell-editor` | 状态/主题切换（静态推断） | `background, border-color` | 120ms | ease（默认） | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/database/styles/results-editing.css:167 | `.row-action-btn` | 交互状态/主题切换（hover/focus/激活等） | `opacity, background, color` | 120ms | ease（默认） | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/database/styles/results-grid.css:80 | `.footer-settings` | 状态/主题切换（静态推断） | `all` | 200ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/database/styles/results-grid.css:168 | `.pagination-btn` | 状态/主题切换（静态推断） | `all` | 200ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/database/styles/results-toolbar.css:41 | `.toolbar-dropdown-item` | 交互状态/主题切换（hover/focus/激活等） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/database/styles/results-toolbar.css:117 | `.toolbar-icon-btn` | 交互状态/主题切换（hover/focus/激活等） | `all` | 200ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/database/styles/results-toolbar.css:329 | `.filter-add-link` | 状态/主题切换（静态推断） | `color` | 120ms | ease（默认） | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/database/styles/results-toolbar.css:477 | `.sort-direction-group button` | 状态/主题切换（静态推断） | `background, color` | 120ms | ease（默认） | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/database/styles/sidebar.css:24 | `.sidebar-resize-handle` | 拖拽调整尺寸 | `background` | 220ms | ease（默认） | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/database/styles/sidebar.css:83 | `.sidebar-icon-btn` | 状态/主题切换（静态推断） | `all` | 200ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/database/styles/sidebar.css:110 | `.group-item` | 状态/主题切换（静态推断） | `all` | 200ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/database/styles/sidebar.css:131 | `.group-arrow` | 状态/主题切换（静态推断） | `transform` | 220ms | ease（默认） | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/database/styles/sidebar.css:183 | `.connection-item` | 状态/主题切换（静态推断） | `all` | 200ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/database/styles/sidebar.css:219 | `.connection-expand-icon` | 状态/主题切换（静态推断） | `transform` | 220ms | ease（默认） | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/database/styles/sidebar.css:262 | `.connection-databases .database-item` | 状态/主题切换（静态推断） | `all` | 200ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/database/styles/sidebar.css:311 | `.connection-databases .db-expand-icon` | 状态/主题切换（静态推断） | `transform` | 220ms | ease（默认） | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/database/styles/sidebar.css:346 | `.category-header` | 状态/主题切换（静态推断） | `all` | 200ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/database/styles/sidebar.css:361 | `.category-icon` | 状态/主题切换（静态推断） | `transform` | 220ms | ease（默认） | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/database/styles/sidebar.css:424 | `.object-item` | 状态/主题切换（静态推断） | `all` | 200ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/database/styles/sidebar.css:509 | `.connection-status-dot` | 状态/主题切换（静态推断） | `all` | 200ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/database/styles/sidebar.css:534 | `.sidebar-search` | 状态/主题切换（静态推断） | `border-color, background` | 160ms | ease（默认） | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/database/styles/status.css:106 | `.copy-btn` | 状态/主题切换（静态推断） | `all` | 200ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/database/styles/status.css:146 | `.layout-btn` | 状态/主题切换（静态推断） | `all` | 200ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/database/styles/workspace.css:45 | `.tab-item` | 交互状态/主题切换（hover/focus/激活等） | `all` | 200ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/database/styles/workspace.css:86 | `.tab-close-btn` | 交互状态/主题切换（hover/focus/激活等） | `all` | 200ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/database/styles/workspace.css:208 | `.search-input` | 交互状态/主题切换（hover/focus/激活等） | `all` | 200ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/database/styles/workspace.css:278 | `.table-row, .structure-row` | 交互状态/主题切换（hover/focus/激活等） | `all` | 200ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/http-client/styles/http-client.scss:221 | `.http-history-row` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/image-hosting/styles/image-hosting.scss:131 | `.drop-zone` | 状态/主题切换（静态推断） | `border-color, background, box-shadow` | 120ms | motion-ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/image-hosting/styles/image-hosting.scss:206 | `.option-switch` | 交互状态/主题切换（hover/focus/激活等） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/image-hosting/styles/image-hosting.scss:319 | `button.task-thumb, button.history-thumb` | 状态/主题切换（静态推断） | `box-shadow` | 120ms | motion-ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/image-hosting/styles/image-hosting.scss:449 | `.history-item` | 状态/主题切换（静态推断） | `border-color` | 120ms | motion-ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/image-hosting/styles/image-hosting.scss:474 | `.history-item-actions` | 状态/主题切换（静态推断） | `opacity` | 120ms | motion-ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/image-viewer/components/ImageThumb/ImageThumb.vue:100 | `.thumb-item` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/image-viewer/index.vue:718 | `.stage-nav-btn` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/image-viewer/index.vue:835 | `.fade-enter-active, .fade-leave-active` | Vue Transition 进入/离开 | `opacity` | 160ms | ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/image-viewer/index.vue:866 | `.zoom-value` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/json-parser/index.vue:303 | `.json-editor .fold-toggle` | 展开/折叠/显隐 | `opacity` | 220ms | ease（默认） | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/json-parser/styles/json-parser.scss:126 | `.jsonpath-hint code` | 状态/主题切换（静态推断） | `border-color, color` | 160ms | ease（默认） | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/json-parser/styles/json-parser.scss:213 | `.context-menu-item` | 状态/主题切换（静态推断） | `background` | 160ms | ease（默认） | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/memory/index.vue:387 | `.knowledge-source` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/password-manager/components/PasswordGeneratorDialog/PasswordGeneratorDialog.vue:561 | `.generator-type` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms；本地 none） |
| src/renderer/src/views/password-manager/components/PasswordGeneratorDialog/PasswordGeneratorDialog.vue:621 | `.strength-progress` | 状态/主题切换（静态推断） | `width, background-color` | 220ms | ease | 是（width） | 是（全局 token→1ms；本地 none） |
| src/renderer/src/views/password-manager/styles/password-manager.scss:54 | `.vault-search` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/password-manager/styles/password-manager.scss:116 | `.tree-node` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/password-manager/styles/password-manager.scss:152 | `.tree-toggle svg` | 状态/主题切换（静态推断） | `transform` | 120ms | ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/password-manager/styles/password-manager.scss:232 | `.node-actions` | 状态/主题切换（静态推断） | `opacity` | 120ms | ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/password-manager/styles/password-manager.scss:347 | `.filter-item` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/password-manager/styles/password-manager.scss:480 | `.sort-arrow` | 状态/主题切换（静态推断） | `transform` | 120ms | ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/password-manager/styles/password-manager.scss:503 | `.entry-table tbody tr` | 状态/主题切换（静态推断） | `background` | 120ms | ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/password-manager/styles/password-manager.scss:580 | `.row-actions` | 交互状态/主题切换（hover/focus/激活等） | `opacity` | 120ms | ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/redis/styles/redis.css:25 | `.shortcut-item` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/redis/styles/redis.css:94 | `.tab-item` | 交互状态/主题切换（hover/focus/激活等） | `all` | 200ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/redis/styles/redis.css:240 | `.menu-item` | 交互状态/主题切换（hover/focus/激活等） | `all` | 200ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/redis/styles/redis.css:302 | `.sidebar-resize-handle` | 拖拽调整尺寸 | `background` | 220ms | ease（默认） | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/redis/styles/redis.css:364 | `.sidebar-icon-btn` | 状态/主题切换（静态推断） | `all` | 200ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/redis/styles/redis.css:402 | `.group-header-row` | 状态/主题切换（静态推断） | `all` | 200ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/redis/styles/redis.css:424 | `.group-expand-icon` | 状态/主题切换（静态推断） | `transform` | 220ms | ease（默认） | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/redis/styles/redis.css:472 | `.connection-item` | 状态/主题切换（静态推断） | `all` | 200ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/redis/styles/redis.css:502 | `.connection-expand-icon` | 状态/主题切换（静态推断） | `transform` | 220ms | ease（默认） | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/redis/styles/redis.css:556 | `.connection-status-dot` | 状态/主题切换（静态推断） | `all` | 200ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/redis/styles/redis.css:579 | `.database-item` | 状态/主题切换（静态推断） | `all` | 200ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/redis/styles/redis.css:641 | `.sidebar-search` | 状态/主题切换（静态推断） | `border-color, background` | 160ms | ease（默认） | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/redis/styles/redis.css:766 | `.view-toggle-btn` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/redis/styles/redis.css:802 | `.key-row` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/redis/styles/redis.css:889 | `.key-row-delete` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/redis/styles/redis.css:1270 | `.row-actions` | 交互状态/主题切换（hover/focus/激活等） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/redis/styles/redis.css:1463 | `.quick-chip` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/settings/components/ImageHostSettingsPanel/ImageHostSettingsPanel.vue:666 | `.provider-card` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/settings/components/ImageHostSettingsPanel/ImageHostSettingsPanel.vue:725 | `.provider-chevron` | 状态/主题切换（静态推断） | `transform` | 180ms | ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/settings/components/ImageHostSettingsPanel/ImageHostSettingsPanel.vue:778 | `.provider-collapse` | 状态/主题切换（静态推断） | `grid-template-rows` | 220ms | ease | 是（grid-template-rows） | 是（全局 token→1ms） |
| src/renderer/src/views/settings/components/McpSettingsPanel/McpSettingsPanel.vue:528 | `.mcp-preset` | 状态/主题切换（静态推断） | `all` | 160ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/settings/components/McpSettingsPanel/McpSettingsPanel.vue:572 | `.mcp-server` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/settings/components/McpSettingsPanel/McpSettingsPanel.vue:704 | `.mcp-add` | 状态/主题切换（静态推断） | `all` | 160ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/settings/components/ShortcutRecorderDialog/ShortcutRecorderDialog.vue:227 | `.recorder-capture` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/settings/styles/settings-lists.css:148 | `.theme-option` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/settings/styles/settings-providers.css:59 | `.provider-add-toggle` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/settings/styles/settings-providers.css:100 | `.provider-add-option` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/settings/styles/settings-providers.css:130 | `.provider-card` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/settings/styles/settings-providers.css:228 | `.provider-chevron` | 状态/主题切换（静态推断） | `transform` | 180ms | ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/settings/styles/settings-providers.css:285 | `.provider-collapse` | 状态/主题切换（静态推断） | `grid-template-rows` | 220ms | ease | 是（grid-template-rows） | 是（全局 token→1ms） |
| src/renderer/src/views/settings/styles/settings-providers.css:432 | `.model-item` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/settings/styles/settings-providers.css:487 | `.model-icon-btn` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/settings/styles/settings-providers.css:556 | `.add-model-btn` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/settings/styles/settings-shell.css:49 | `.settings-sidebar` | 状态/主题切换（静态推断） | `width` | 220ms | cb(0.4,0,0.2,1) | 是（width） | 是（全局 token→1ms） |
| src/renderer/src/views/settings/styles/settings-shell.css:77 | `.settings-nav-tool` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/settings/styles/settings-shell.css:101 | `.settings-nav-collapse-icon` | 状态/主题切换（静态推断） | `transform` | 220ms | ease（默认） | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/settings/styles/settings-shell.css:137 | `.settings-menu-item` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/settings/styles/settings-shell.css:279 | `.form-group` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/sql-generator/index.vue:452 | `.mode-option` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/sql-generator/index.vue:464 | `.mode-option::before` | 状态/主题切换（静态推断） | `background` | 120ms | motion-ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/staging/index.vue:373 | `.staging-search` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/staging/index.vue:469 | `.staging-item` | 状态/主题切换（静态推断） | `border-color, background` | 160ms | ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/staging/index.vue:549 | `.staging-actions` | 状态/主题切换（静态推断） | `opacity` | 160ms | ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/staging/index.vue:569 | `.staging-actions button` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/terminal/styles/terminal.css:63 | `.terminal-tab` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/terminal/styles/terminal.css:344 | `.settings-preset` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/unix-timestamp/index.vue:474 | `.timestamp-item` | 状态/主题切换（静态推断） | `all` | 150ms | ease | 是（all，潜在） | 是（全局 token→1ms） |
| src/renderer/src/views/wechat-formatter/styles/wechat-formatter.scss:229 | `.wx-preview-card` | 状态/主题切换（静态推断） | `max-width` | 220ms | ease | 是（max-width） | 是（全局 token→1ms） |

## 附录 B：animation 清单（46 条）

- 列含义：`keyframes → 属性` 给出关键帧实际动画属性；`时长` 标注 `once`/`infinite`；`布局` 全部为否（关键帧属性中没有 width/height/top/left/margin/padding 等布局属性）；`reduced-motion` 中 `是（全局 token→1ms）` 表示被 tokens.css reduce 覆盖，`是（本地 none...）` 表示由本地 @media 块关闭，`部分（本地缩短至 ...，仍 infinite）` 表示只减速未停用，`否` 表示当前两处都没有覆盖。
- 20 条 infinite、22 条 >250ms；>250ms 的判定见 §2.4。

| 文件:行 | 选择器 | 触发（静态推断） | keyframes → 属性 | 时长 | 缓动 | 布局 | reduced-motion |
| --- | --- | --- | --- | --- | --- | --- | --- |
| src/renderer/src/App.vue:253 | `.page-enter-active` | Vue Transition 进入/离开 | `page-in → opacity, transform` | 160ms，once | motion-ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/components/base/MessageDialog/style.module.scss:37 | `.messageDialog` | 挂载/显示入场 | `message-dialog-in → transform, opacity` | 180ms，once | motion-ease | 否 | 是（本地 none + 全局 token→1ms） |
| src/renderer/src/components/base/Toast/style.module.scss:81 | `.toastSpinner` | 加载/运行指示状态（循环） | `toast-spin → transform` | 800ms，infinite | linear | 否 | 否 |
| src/renderer/src/components/business/AboutDialog/AboutDialog.vue:133 | `.about-dialog` | 挂载/显示入场 | `about-dialog-in → transform, opacity` | 180ms，once | motion-ease | 否 | 是（本地 none + 全局 token→1ms） |
| src/renderer/src/components/business/AppShell/style.module.scss:237 | `.navBadge.running` | 加载/运行指示状态（循环） | `nav-badge-spin → transform` | 900ms，infinite | linear | 否 | 部分（本地缩短至 3s，仍 infinite） |
| src/renderer/src/components/business/AppTitleBar/style.module.scss:258 | `.attentionPill .attentionDot.spin` | 加载/运行指示状态（循环） | `attention-spin → transform` | 900ms，infinite | linear | 否 | 部分（本地缩短至 3s，仍 infinite） |
| src/renderer/src/components/business/ImagePreviewDialog/ImagePreviewDialog.vue:284 | `.image-preview-overlay` | 挂载/显示入场 | `image-preview-in → opacity` | 160ms，once | motion-ease | 否 | 是（本地 none + 全局 token→1ms） |
| src/renderer/src/components/business/ImagePreviewDialog/ImagePreviewDialog.vue:447 | `.preview-spinner` | 加载/运行指示状态（循环） | `preview-spin → transform` | 800ms，infinite | linear | 否 | 否 |
| src/renderer/src/components/business/InlineAiDialog/InlineAiDialog.vue:239 | `.inline-ai-dialog` | 挂载/显示入场 | `inline-ai-in → transform, opacity` | 180ms，once | motion-ease | 否 | 是（本地 none + 全局 token→1ms） |
| src/renderer/src/components/business/InlineAiDialog/InlineAiDialog.vue:393 | `.inline-ai-spinner` | 加载/运行指示状态（循环） | `inline-ai-spin → transform` | 800ms，infinite | linear | 否 | 部分（本地缩短至 2s，仍 infinite） |
| src/renderer/src/components/business/OnboardingDialog/OnboardingDialog.vue:295 | `.onboard-dialog` | 挂载/显示入场 | `onboard-dialog-in → transform, opacity` | 180ms，once | motion-ease | 否 | 是（本地 none + 全局 token→1ms） |
| src/renderer/src/components/business/PluginInstallDialog/PluginInstallDialog.vue:446 | `.plugin-dialog` | 挂载/显示入场 | `plugin-dialog-in → transform, opacity` | 180ms，once | motion-ease | 否 | 是（本地 none + 全局 token→1ms） |
| src/renderer/src/components/business/SearchModal/styles/search-modal.scss:28 | `.search-modal` | 挂载/显示入场 | `search-modal-in → transform, opacity` | 180ms，once | motion-ease | 否 | 是（本地 none + 全局 token→1ms） |
| src/renderer/src/components/business/SkillDetailDialog/SkillDetailDialog.vue:136 | `.skill-dialog` | 挂载/显示入场 | `skill-dialog-in → transform, opacity` | 180ms，once | motion-ease | 否 | 是（本地 none + 全局 token→1ms） |
| src/renderer/src/components/electron/UpdateDialog/styles/update-dialog.scss:21 | `.update-dialog` | 挂载/显示入场 | `update-dialog-in → transform, opacity` | 180ms，once | motion-ease | 否 | 是（本地 none + 全局 token→1ms） |
| src/renderer/src/components/electron/UpdateDialog/styles/update-dialog.scss:207 | `.update-spinner` | 加载/运行指示状态（循环） | `update-spin → transform` | 800ms，infinite | linear | 否 | 否 |
| src/renderer/src/styles/activity.css:122 | `.activity-spinner` | 加载/运行指示状态（循环） | `activity-spin → transform` | 800ms，infinite | linear | 否 | 部分（本地缩短至 2s，仍 infinite） |
| src/renderer/src/styles/extensions.css:311 | `.ext-spinner` | 加载/运行指示状态（循环） | `ext-spin → transform` | 800ms，infinite | linear | 否 | 否 |
| src/renderer/src/styles/extensions.css:463 | `.ext-grid.stagger-in > .ext-card` | 挂载/显示入场 | `ext-card-in → opacity, transform` | 160ms，once | motion-ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/styles/global/layout.css:252 | `.error-toast` | 错误提示弹出 | `slideDown → opacity, transform` | 300ms，once | ease | 否 | 否 |
| src/renderer/src/views/chat/components/ChatApprovalCard.vue:226 | `</AppButton> </div> </div> </template> .approval-card` | 挂载/显示入场 | `step-in → opacity, transform` | 120ms，once | motion-ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/agent-panels.css:66 | `.is-motion .agent-plan` | 挂载/显示入场 | `step-in → opacity, transform` | 120ms，once | motion-ease | 否 | 是（本地 none + 全局 token→1ms） |
| src/renderer/src/views/chat/styles/agent-panels.css:181 | `.is-motion .agent-reflection` | 挂载/显示入场 | `step-in → opacity, transform` | 120ms，once | motion-ease | 否 | 是（本地 none + 全局 token→1ms） |
| src/renderer/src/views/chat/styles/agent-panels.css:221 | `.agent-summary` | 挂载/显示入场 | `step-in → opacity, transform` | 120ms，once | motion-ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/chat/styles/context-panel.css:169 | `.ctx-live-dot.active` | 流式/思考/live 状态（循环） | `thinking-breathe → opacity, transform` | 1400ms，infinite | ease-in-out | 否 | 是（本地 none + 全局 token→1ms） |
| src/renderer/src/views/chat/styles/context-panel.css:528 | `.ctx-run.running .ctx-run-dot` | 流式/思考/live 状态（循环） | `thinking-breathe → opacity, transform` | 1400ms，infinite | ease-in-out | 否 | 是（本地 none + 全局 token→1ms） |
| src/renderer/src/views/chat/styles/message-content.css:81 | `.chat-message-text .stream-caret` | 流式/思考/live 状态（循环） | `stream-caret → opacity` | 900ms，infinite | steps(1, end) | 否 | 是（本地 none） |
| src/renderer/src/views/chat/styles/message-content.css:325 | `.loading-indicator span` | 流式/思考/live 状态（循环） | `bounce → transform` | 1400ms，infinite | ease-in-out | 否 | 是（本地 none + 全局 token→1ms） |
| src/renderer/src/views/chat/styles/message-thread.css:9 | `.message.is-enter` | 挂载/显示入场 | `message-in → opacity, transform` | 160ms，once | motion-ease | 否 | 是（本地 none + 全局 token→1ms） |
| src/renderer/src/views/chat/styles/message-thread.css:173 | `.is-motion .agent-step` | 挂载/显示入场 | `step-in → opacity, transform` | 120ms，once | motion-ease | 否 | 是（本地 none + 全局 token→1ms） |
| src/renderer/src/views/chat/styles/message-thread.css:243 | `.chat-mini-spinner` | 加载/运行指示状态（循环） | `spin → transform` | 800ms，infinite | linear | 否 | 否 |
| src/renderer/src/views/chat/styles/motion.css:5 | `.messages-wrap, .runs-panel, .memory-panel` | 挂载/显示入场 | `tab-in → opacity, translate` | 120ms，once | motion-ease | 否 | 是（本地 none + 全局 token→1ms） |
| src/renderer/src/views/chat/styles/motion.css:21 | `.menu-pop` | 挂载/显示入场 | `menu-pop → opacity, scale` | 120ms，once | motion-ease | 否 | 是（本地 none + 全局 token→1ms） |
| src/renderer/src/views/chat/styles/motion.css:83 | `.attachment-chip` | 挂载/显示入场 | `chip-in → opacity, scale` | 120ms，once | motion-ease | 否 | 是（本地 none + 全局 token→1ms） |
| src/renderer/src/views/chat/styles/rail-groups.css:180 | `.session-item .session-dot.is-run` | 加载/运行指示状态（循环） | `session-run-spin → transform` | 900ms，infinite | linear | 否 | 部分（本地缩短至 3s，仍 infinite） |
| src/renderer/src/views/chat/styles/thought-chain.css:97 | `.thought-live span` | 流式/思考/live 状态（循环） | `thinking-breathe → opacity, transform` | 1400ms，infinite | ease-in-out | 否 | 是（本地 none + 全局 token→1ms） |
| src/renderer/src/views/clipboard/styles/clipboard.scss:71 | `.clipboard-spinner` | 加载/运行指示状态（循环） | `clipboard-spin → transform` | 1000ms，infinite | linear | 否 | 是（本地 none） |
| src/renderer/src/views/dashboard/styles/dashboard.scss:1009 | `:is(.hero-stats, .picks-grid, .recent-grid) > *` | 挂载/显示入场 | `card-in → opacity, transform` | 160ms，once | motion-ease | 否 | 是（全局 token→1ms） |
| src/renderer/src/views/database/styles/results-editing.css:394 | `.loading-spinner` | 加载/运行指示状态（循环） | `db-spin → transform` | 800ms，infinite | linear | 否 | 否 |
| src/renderer/src/views/image-hosting/styles/image-hosting.scss:401 | `.mini-spinner` | 加载/运行指示状态（循环） | `task-spin → transform` | 700ms，infinite | linear | 否 | 否 |
| src/renderer/src/views/image-viewer/index.vue:824 | `.spinner` | 加载/运行指示状态（循环） | `image-viewer-spin → transform` | 800ms，infinite | linear | 否 | 否 |
| src/renderer/src/views/password-manager/styles/password-manager.scss:674 | `.vault-modal` | 挂载/显示入场 | `vault-modal-in → transform, opacity` | 180ms，once | motion-ease | 否 | 是（本地 none + 全局 token→1ms） |
| src/renderer/src/views/settings/styles/settings-rows.css:51 | `.setting-row.is-search-hit` | 设置搜索结果定位高亮 | `settings-search-hit → background, box-shadow` | 1600ms，once | ease-out | 否 | 是（本地 none） |
| src/renderer/src/views/sql-generator/index.vue:627 | `.generate-spinner` | 加载/运行指示状态（循环） | `generate-spin → transform` | 700ms，infinite | linear | 否 | 否 |
| src/renderer/src/views/wechat-formatter/styles/wechat-formatter.scss:673 | `.wx-drawer` | 挂载/显示入场 | `wx-drawer-in → transform` | 220ms，once | motion-ease | 否 | 是（本地 none + 全局 token→1ms） |
| src/renderer/src/views/wechat-formatter/styles/wechat-formatter.scss:677 | `.wx-modal` | 挂载/显示入场 | `wx-modal-in → transform, opacity` | 180ms，once | motion-ease | 否 | 是（本地 none + 全局 token→1ms） |
