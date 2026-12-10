# SQLite 仓储约定

跨模块的配置/存储规则见 [.agents/rules/config-storage.md](../../../../.agents/rules/config-storage.md)；本文件是该目录的就近版本。

## 表约定

- 每张表必须包含 `id`、`created_at`、`updated_at` 三列，仓储写入时同步维护（`sqlite.spec.ts` 校验）
- schema 变更只能向 `schema.ts` 追加迁移条目（`PRAGMA user_version`），**不得改写既有条目**
- 表结构、列名与逻辑关系只在 `tableCatalog.ts` 的 `TABLE_SPECS` 声明（`cascade` / `none`）；仓储用 `TABLE_COLUMNS` 取列名，`cascadeDeleteStatements` / `truncateTableStatements` 生成级联删除；`tests/tableCatalog.spec.ts` 校验目录与迁移后的实际 schema 一致，仓储不得再写本地列名数组

## 通用层（repositoryKit.ts）

- 串行写队列：`createWriteQueue` / `createStorageWriter`
- 分页：`resolvePage` / `queryPage`
- 插入与 upsert：`insertStatement`
- 保留裁剪：`retentionStatement`
- `app_state` 读写与 JSON 行解析

仓储文件不得再各自维护 `writeQueue` / `clampLimit` / `parsePayload` 副本，由 `tests/repositoryKit.spec.ts` 校验。

## 涉及模块

`chatRepository`、`activityRepository`、`knowledgeRepository` 等仓储位于本目录，知识库索引（`knowledge_files` + FTS、trigram、SHA-1 签名刷新）见 [.agents/rules/ai-agent.md](../../../../.agents/rules/ai-agent.md#记忆工作区与知识库)。
