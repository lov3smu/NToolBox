# 数据库客户端

渲染页面内的规范（结果网格、冻结列、搜索、导出交互）见 [src/renderer/src/views/database/AGENTS.md](../../src/renderer/src/views/database/AGENTS.md)；本文件覆盖跨进程规则。

## 结构

- 页面位于 `views/database/`（components / state / styles / query / table / composables 分层）；主进程服务在 `services/database/`（`index.ts` re-export 门面 + state/helpers/connection/query/sessions/schema/tableData/users/export 子模块，另有 `sshTunnel.ts`、`dbAuditLog.ts`、`backupScheduler.ts`）
- 功能面：连接、查询、导出/转移、会话/锁、用户权限、表设计器、结果集编辑、大字段懒加载、过滤/排序、字段/列管理、已保存查询/收藏

## 结果与导出

- 临时查询结果在 `normalizeResult` 内由 `capResultRows` 硬顶 `DATABASE_RESULT_ROW_LIMIT`（20000），溢出置 `truncated`，结果页脚显示「已截断」
- 导出/转移的脱敏使用 `shared/dataMasking.ts` 预设 + 关键词匹配，在主进程导出与渲染层复制路径同时生效
- 结果视图支持表格 ↔ 依赖free SVG 图表（`components/business/QueryChart.vue`）

## 连接安全

- SSH 隧道（`services/database/sshTunnel.ts`）与 SSL 选项按连接保存；连接密码与其他凭据不回传明文，凭据轮换见 [constraints.md](../constraints.md#安全红线)
- 备份任务经 `shared/backupTasks.ts` 持久化并由 `database/backupScheduler.ts` 调度；结构/操作变更写 `database/dbAuditLog.ts` 审计，规则来自 `shared/sqlAudit.ts`
- 保存连接在 CLI / MCP Server 等只读场景必须强制 `forceReadOnly: true`（`shared/databaseConnection.ts` 的 `buildConnectionConfig`）

## JDBC 引擎

- `jdbc` 是 `shared/databaseEngines.ts` 中的引擎类型，默认能力保守：连接/查询/表浏览/数据编辑/导出/事务开，服务端特性关
- 运行时需要 JRE 8+ 与用户提供的驱动 JAR。桥接产物 `resources/jdbc/NtbJdbcBridge.class`（源码同目录 `NtbJdbcBridge.java`，`npm run build:jdbc` 重建，target Java 8）
- `services/database/engines/jdbcBridge.ts` 按连接 spawn `java -cp <resources/jdbc>:<jars> NtbJdbcBridge`，走 stdin/stdout JSON lines（`connect/info/ping/databases/tables/columns/tableMeta/query/begin/commit/rollback/close`），子进程退出时以 `bridgeExited` 拒绝挂起调用（`openJdbcSession` 懒重启），应用退出时 `shutdownJdbcBridges()` 防止孤儿 Java 进程
- 驱动 JAR 经原生多选 `dbSelectJdbcDriverFiles` 选择，由 `validateJdbcDriverPaths`（绝对路径且存在的 `.jar`）校验；渲染层不得读取驱动路径
- JDBC 的 SQL 生成必须走 `dialectOf(entry)` / `jdbcDialect`（驱动 `quoteString`、castText、空安全等值、占位符转换）与 `jdbcTableRef`，禁止硬编码引号字符；别名必须引号包裹（如 `SELECT COUNT(*) AS ${dialect.quote('total')}`，部分驱动会大写未加引号的别名）

## 验证

- 数据库功能用一次性容器验证，**绝不触碰用户运行中的容器**（mysql57:3306、redis:6379）
