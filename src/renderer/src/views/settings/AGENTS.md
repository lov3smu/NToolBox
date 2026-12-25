# 设置页约定

设置页设计系统与控件规则见 [.agents/rules/ui-design.md](../../../../../.agents/rules/ui-design.md)（设置页设计系统、下拉与选择控件、服务项保存与校验）；本文件是 `views/settings/` 的就近版本。

## 结构与样式

- 页面 = 左侧菜单（返回应用 + 搜索框 + 分组标签）+ 内容区；面板组件在 `panels/*.vue`，由 `settingsState.ts` 根工厂驱动（域工厂在 `state/`）
- 根工厂的域组合、依赖扇入与自动保存/深链保存时序基线见 [SET-01 报告](../../../../../docs/architecture/settings-state-coupling.md)；SET-02 已将生命周期/保存协议编排抽到 `state/lifecycle.ts`，根工厂只创建域状态并通过稳定 `flush`/`getKind` 端口接线。改动根工厂、保存或深链前对照报告现状与 [SET-02 / SET-08 记录](../../../../../docs/engineering-execution-plan.md)，并先跑相关守卫测试
- `navigationState` 的 `settingsContentRef` 由根工厂返回并由 `index.vue` setup 解构；模板 ref 必须接回 setup，绑定由 `index.spec.ts` 守卫，避免出现只写模板 ref 的断链
- 面板样式集中在 `styles/settings.css`，以 `@scope (.settings-layout)` 限定——**面板组件不得写 `<style scoped>`**，只在 `settings.css` 里按域维护
- 行结构用设计系统类：`setting-section*`、`setting-row`、`setting-row-text/label/desc`、`setting-row-control`、`input-field`、`switch`

## 导航与深链

- 标签顺序按功能分组：通用/外观/快捷键 → 模型/AI 助手/网络 → 数据库客户端/SQL 脚本生成/图床配置 → 扩展管理/工具模块/存储/关于；新增标签插入对应分组
- 侧栏搜索按标签名 / `keywords`（`src/shared/settingsTabs.ts`）/ id 过滤；无匹配显示「没有匹配的设置项」
- 命令面板与外部深链统一 `?tab=<id>`；`Settings` 监听 `route.query.tab`，切页前先冲刷自动保存，并兼容旧别名（`database-editor` / `database` / `scripttype` / `mcp`）
- 设置导航（含返回应用）与顶部导航按钮的名称提示用原生 `title`（系统提示框不主题化，属有意例外），不要包 `HoverPopover`

## 保存与控件

- 同步、配置导入/导出与托管配置动作在写配置前先等待当前挂起的自动保存；配置导出与托管配置「立即同步」同样不得绕过 flush，成功后的 reload/Toast 时序保持
- 服务商/模型写入统一走 `state/modelPersistence.ts`：卡片保存/移除、聊天默认模型选择与 model kind 自动保存串行，显式写入前先冲刷当前挂起自动保存；不要绕过该端口直接 `patchConfig`，也不要把卡片字段加入自动保存签名
- 显式写入基线：服务商卡片保存/移除与聊天模型选择必须携带 last-saved 基线调用 `patchConfig(payload, base)`（provider、keys/base_urls/models、fallback、custom providers 或 model 映射）；模型 provider 基线在 flush 后从 `modelPersistence.getSavedModelState()` 读取，provider 卡片在成功后同步内部 `savedCustomProviders` 与状态快照。自动保存条目与主进程差量（含 provider 的 `ai.custom_providers`）共用 `src/shared/configArrayMerge.ts` 的标识/上限规则。其它只写所属窄字段的面板与托管配置/导入导出等全量操作不传基线，保持最后写入/显式覆盖语义，不要为扩大范围顺手迁移
- 设置根工厂订阅 `configChanged`，只合并 7 个自动保存 kind：按字段三向合并（复杂对象拆到子字段；fallbackModels、工具 allow/block/grant、SQL databases/script_types 等自动保存可标识数组由共享 `src/shared/configArrayMerge.ts` 提供按值/取键及上限规则，元素合并、空/重复标识或超限回退本地整数组），本地未保存优先，外部只刷新未编辑字段；服务商卡片、图床等显式草稿不自动覆盖。合并只推进内部基线、不写回配置，默认跳过不完整 section
- 自动保存 `flush` 在构建 payload 前等待在途外部配置合并（`beforeFlush`），避免用合并前的旧本地值覆盖外部改动；关闭流程同样等待在途合并
- 自动保存写入走 `patchConfig(payload, base)`：`base` 为该 kind 的上次保存/外部合并基线，主进程在写队列执行时基于最新配置计算并只合并叶子差量/按共享规则合并数组；不要绕过基线直接写完整旧 payload。保存期间若外部合并推进了基线，`useAutoSaveConfig` 不会用旧快照覆盖新基线
- 新增/改名自动保存字段时同步更新 `state/autoSaveExternalEntries.ts` 的合并映射，否则该字段不参与外部 `configChanged` 合并
- 新增/修改可合并数组时同步 `src/shared/configArrayMerge.ts` 的标识与上限规则，自动保存与主进程差量共用这一份；不要在两处各写一套 `arrayKey`/`arrayMax`
- macOS 设置窗口原生关闭由主进程发 `settings-close-requested`，渲染层等待当前自动保存 flush 后再调用 `windowClose`；应用退出/退出菜单由 `before-quit` 拦截并请求设置窗口冲刷，窗口关闭后再恢复 `app.quit()`；非 macOS 普通关闭与已显式冲刷的关闭路径绕过握手，避免重复触发
- 默认自动保存：开关/下拉约 400ms 防抖、文本失焦保存；切换标签/关闭/卸载前强制冲刷；按组校验（非法值阻止该组保存，强制冲刷时 Toast）
- 服务商、图床等卡片保留显式「保存 / 还原」，卡片内编辑不随页面自动保存
- 下拉一律 `AppSelect` / `SettingModelPicker`，禁止原生 `<select>` / `datalist`；所有表单控件走通用组件（app 级规则见 ui-design.md）
- 凭据字段回传前脱敏 `********`，保存回填逻辑在 `shared/secrets.ts`；新增密钥字段必须接入 mask/restore（见 [.agents/constraints.md](../../../../../.agents/constraints.md#安全红线)）

## 宽度

- 设置页内容区恒按标准宽度（`max-width: 1120px` 居中），不随 外观 → 内容宽度 变化
