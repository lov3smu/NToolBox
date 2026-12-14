# MOTION-02：超时动效与布局动画整改

> 日期：2026-12-22　｜　任务：MOTION-02　｜　审计：[MOTION-01 审计](../engineering-audits/motion-transition-audit.md)　｜　验收范围：359 条动效声明、reduced-motion、布局过渡与 JS 平滑滚动

## 1. 结果摘要

- 9 条无效的 `property var(--transition-*)` 声明全部改为显式属性和时长/easing token。
- `--transition-fast/normal/slow` 从 `all ...` 改为显式可过渡视觉属性；扫描结果中 transition 含 `all` 为 0 条。
- `prefers-reduced-motion: reduce` 下复合 transition token 为 `none`，`--spinner-duration` 为 `0s`；原未覆盖的 10 个 spinner 全部补本地 `animation: none`，5 个仅被减慢的无限动画改为停止。
- 21 条仍 >250ms 的声明全部是功能性的 animation（20 个加载/运行/思考/流式指示 + 1 个设置搜索定位高亮），均有 reduced-motion 停止/静态兜底；transition 已无 >250ms 声明。
- xterm/CodeMirror 第三方样式在 reduced-motion 下有本地覆盖；7 处 JS 平滑滚动改用 reduced-motion 感知的 `auto` 行为。

## 2. 整改内容

### 2.1 transition 与时长

- 全局 token 只过渡视觉属性（颜色、背景色、边框色、阴影、透明度、transform、filter、backdrop-filter、outline、fill/stroke、text-shadow、text-decoration-color、border-radius 等），不再使用 `all`，避免带动宽度/高度/间距等布局属性。reduced-motion 下 token 直接为 `none`；正常模式 fast/normal/slow 仍为 150/200/300ms，当前没有 activity transition 使用 slow token。
- 修正 9 处与复合 token 拼接的无效声明（dev-tools、template-center、chat 上下文/rail、database、profiles、redis）。
- `McpSettingsPanel.vue` 的 2 处显式 `all` transition 改为视觉属性；`.question-mark::before` 的 width 动画改为固定宽度上的 `scaleX`。
- 保留明确的布局 transition 例外：侧栏/设置/排版预览宽度、进度条、拖拽/调整大小手柄、以及 `grid-template-rows` 可折叠区域（遵循 `.agents/rules/ui-design.md` 的折叠卡片约定）。这些规则没有改成 transform 以免改变 resize、折叠高度或语义；其所在 DOM 不受 `all` 扩散影响。普通 token 使用者中原来靠 `all` 联动的布局属性（间距、尺寸等）现在直接变化，这是本轮移除布局动效的预期行为。

### 2.2 >250ms 与 reduced-motion

| 类别 | 数量/对象 | reduced-motion 行为 |
| --- | --- | --- |
| 功能性无限动画 | Toast、AppShell 导航徽标、AppTitleBar 注意点、ImagePreview、InlineAiDialog、UpdateDialog、activity、extensions、chat 上下文/运行点、stream caret、loading indicator、chat mini spinner、rail session dot、thought-live、clipboard、database loading、image-hosting mini、image-viewer、sql-generator 等 20 项 | 本地或 chat `motion.css` 的 `animation: none`；静态圆环/点/文本仍可见。`--spinner-duration` 再统一为 `0s` |
| 产品例外：设置搜索命中高亮 | `settings-search-hit` 1.6s 单次；定位反馈需要可见时长 | 已有本地 `animation: none`，保留静态 outline |
| 加载指示器覆盖补齐 | 10 个原先完全无 reduced 规则的 spinner，以及 `--spinner-duration` 未覆盖的问题 | 本地 `animation: none` + `--spinner-duration: 0s` |
| 仅减慢仍无限 | 5 个（导航/设置/内联 AI/activity/rail session 点） | 改为 `animation: none`，保留静态状态形状 |
| 第三方依赖 | xterm 滚动条 transition（100/800ms）、CodeMirror 光标闪烁（1.2s） | terminal/layout CSS 覆盖，reduced-motion 下关闭；正常模式不改依赖行为 |

保留的“长期存在但非无限循环”的搜索高亮有产品理由并已有 reduced-motion 兜底；流式 caret 与 live/thinking 状态在 reduced-motion 下静态显示，不删除状态提示本身。没有通过删除加载状态或改变功能行为来满足时长规则。

### 2.3 JS 平滑滚动

以下 7 处原直接使用 `behavior: 'smooth'`，现读取 `prefers-reduced-motion: reduce`，命中时使用 `auto`，其余保持原有平滑行为：

- `useChatMessageList.ts` 的定位与滚到底部；
- `useMarkdownWorkspace.ts` 的标题定位与预览内锚点；
- `settings/state/actionsState.ts` 新增数据库/脚本类型的定位；
- `useWechatFormatter.ts` 的标题定位。

已有的 Dashboard 分组导航和 Settings 搜索定位守卫保持不变。

## 3. 验证

- 静态扫描（按声明解析、token 展开、无效声明/含 `all` 检测）得到 **359 条声明、313 条 transition、46 条 animation、0 条无效、transition 含 `all` 0 条**。最大时长分布仍包含功能性 >250ms animation；无 transition >250ms。
- 新增 `tests/motionPolicy.spec.ts`（2 例）作为回归守卫：检查所有 renderer CSS/SCSS/Vue 样式块中 transition 不再使用 `all` 或“属性后接复合 transition token”，并检查 `--transition-fast/normal/slow` token 本身不含 `all`。
- `npm run test:e2e` 通过（隔离 XDG、CDP 路由/设置/插件/业务流），验证改动后应用可启动和主要页面交互未坏。全量最终 **331 文件 / 2219 用例**通过；构建、format、lint、typecheck、structure 按最终验证记录复跑。
- 边界：未做真实系统“减少动态效果”开关下的逐页人工截图/动画帧验收；reduced-motion 规则通过本地 CSS 静态检查和 `motionPolicy` 守卫核对。没有修改 `node_modules` 或第三方库内部样式；通过 CSS 覆盖实现。`grid-template-rows` 折叠动画、显式宽度/进度条/拖拽 transition 是保留的布局例外，不按 transform 化处理。
