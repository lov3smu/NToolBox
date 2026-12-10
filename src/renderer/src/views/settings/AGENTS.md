# 设置页约定

设置页设计系统与控件规则见 [.agents/rules/ui-design.md](../../../../../.agents/rules/ui-design.md)（设置页设计系统、下拉与选择控件、服务项保存与校验）；本文件是 `views/settings/` 的就近版本。

## 结构与样式

- 页面 = 左侧菜单（返回应用 + 搜索框 + 分组标签）+ 内容区；面板组件在 `panels/*.vue`，由 `settingsState.ts` 根工厂驱动（域工厂在 `state/`）
- 面板样式集中在 `styles/settings.css`，以 `@scope (.settings-layout)` 限定——**面板组件不得写 `<style scoped>`**，只在 `settings.css` 里按域维护
- 行结构用设计系统类：`setting-section*`、`setting-row`、`setting-row-text/label/desc`、`setting-row-control`、`input-field`、`switch`

## 导航与深链

- 标签顺序按功能分组：通用/外观/快捷键 → 模型/AI 助手/网络 → 数据库客户端/SQL 脚本生成/图床配置 → 扩展管理/关于；新增标签插入对应分组
- 侧栏搜索按标签名 / `keywords`（`src/shared/settingsTabs.ts`）/ id 过滤；无匹配显示「没有匹配的设置项」
- 命令面板与外部深链统一 `?tab=<id>`；`Settings` 监听 `route.query.tab`，切页前先冲刷自动保存，并兼容旧别名（`database-editor` / `database` / `scripttype` / `mcp`）
- 设置导航（含返回应用）与顶部导航按钮的名称提示用原生 `title`（系统提示框不主题化，属有意例外），不要包 `HoverPopover`

## 保存与控件

- 默认自动保存：开关/下拉约 400ms 防抖、文本失焦保存；切换标签/关闭/卸载前强制冲刷；按组校验（非法值阻止该组保存，强制冲刷时 Toast）
- 服务商、图床等卡片保留显式「保存 / 还原」，卡片内编辑不随页面自动保存
- 下拉一律 `AppSelect` / `SettingModelPicker`，禁止原生 `<select>` / `datalist`；所有表单控件走通用组件（app 级规则见 ui-design.md）
- 凭据字段回传前脱敏 `********`，保存回填逻辑在 `shared/secrets.ts`；新增密钥字段必须接入 mask/restore（见 [.agents/constraints.md](../../../../../.agents/constraints.md#安全红线)）

## 宽度

- 设置页内容区恒按标准宽度（`max-width: 1120px` 居中），不随 外观 → 内容宽度 变化
