# 数据库页面约定

跨进程的数据库规则（连接安全、JDBC、导出限制、审计）见 [.agents/rules/database.md](../../../../../.agents/rules/database.md)；本文件是 `views/database/` 的就近版本。

## 页面结构

- 页面按 components / state / query / table / composables / styles 拆分，入口 `index.vue` 只保留模板 + props/emits + 解构（大文件拆分见 [.agents/conventions.md](../../../../../.agents/conventions.md#大文件拆分)）
- 唯一允许渲染原生输入控件的例外：`components/TypedCellInput.vue`（依赖原生焦点与提交行为，`tests/sharedControls.spec.ts` 白名单）

## 结果网格易用性

实现集中在 `resultGrid.ts`（纯函数，单测 `dbResultGrid.spec.ts`），模板不要重算这些几何：

- 行号列按分页偏移 `rowNumberBase` 计数
- 搜索防抖 180ms，扫描全部结果（不止已渲染行），命中按行对象身份定位并自动扩大渲染窗口；「仅匹配」筛选基于同一身份集合
- 冻结前 1–6 列按 连接|库 记忆（localStorage `ntoolbox-db-result-frozen`）；sticky 偏移 = 行选择列 + 行号列 + 已冻结列宽；`table-layout: fixed` 仅在冻结时启用
- 右键可复制整行/选区为 JSON；底部显示选区行列数与数值统计
- 结果切换表格 ↔ 依赖 free SVG 图表（`components/business/QueryChart.vue`）

## 结果与编辑边界

- 临时查询结果由 `capResultRows` 硬顶 `DATABASE_RESULT_ROW_LIMIT`（20000），溢出置 `truncated`，页脚显示「已截断」
- 大字段懒加载；日期选择器在单元格内复用固定行高（33px/26px 与网格行高耦合，属刻意值，勿随手 token 化）
- 导出/转移脱敏走 `shared/dataMasking.ts`（主进程导出与渲染层复制同时生效）
- SQL 生成相关一律走 `query/` 目录的纯函数；JDBC 方言规则见 rules/database.md（不得在渲染层拼引号）

## 验证

- 数据库功能用一次性容器验证，绝不触碰用户运行中的容器（mysql57:3306、redis:6379）
