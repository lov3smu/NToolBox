# ADR 0001：能力、运行产物与任务的边界

- 状态：已采纳
- 日期：2026-12-14
- 适用范围：能力清单、后台 Agent 运行产物（Output）、后续任务模型（Work）

## 背景

NToolBox 的能力已经同时暴露在工具页、AI 技能、CLI、MCP 与命令面板；Agent 能力也可以在对话、计划任务与本地自动化中运行。继续增加单独的工具页会造成入口、参数说明与风险元数据重复，也会让运行结果缺少稳定归属。

现有 `services/sqlite/artifactRepository.ts` 保存的是 `tool_results` / `tool_snapshots`（工具调用结果与文件快照），不承担用户可见结果的角色，因此本决策不使用 `Artifact` 表示产品对象。

## 决策

### Capability

能力清单只描述元数据与入口绑定：

- `id`、`title`、`description`、`group`、`risk`；
- `surfaces`：工具页路径、AI 技能（名称 + 可选 action）、CLI 命令、MCP 工具名；
- 执行仍由现有内置技能 handler 完成，不新建第二套执行器。

首期覆盖 codec、text、regex、diff、timestamp、json、yaml 七个纯读取能力，由测试守卫与技能清单、CLI、MCP、导航入口的一致性。

### Output

Output 是一次运行产生的用户可见结果，存储于 SQLite 表 `work_outputs`：

- 字段：`id`、`source`、`source_id`、`run_id`、`kind`、`title`、`content`、`excerpt`、`status`、`workspace`、`files_json`、`created_at`、`updated_at`；
- 幂等键：`source + source_id + run_id`；
- 内容上限 50,000 字符，excerpt 上限 280 字符；文件路径以 JSON 数组保存；
- 另建 `work_outputs_fts`（trigram）用于检索，短查询使用 LIKE 兜底；
- 固定保留策略：最多 1000 条、30 天；后续再开放配置；
- 仅本地保存，不进入配置同步、团队资源包、配置导出或日志正文。

### Work

Work 是后续才实现的任务模型（触发、步骤、审批、运行、产物）。M1 只定义边界，不建立第二套任务执行系统；现有 Chat 任务、计划任务与自动化的运行结果可以先写入 Output。

## 兼容性与回滚

- 不改变现有 `skill.json`、CLI 输出、MCP 工具名与 IPC 既有响应结构；新 IPC 只做加法。
- 输出写入失败只记日志，不影响任务本身的成功/失败状态。
- 新表迁移为追加式；需要回退时可以停止写入并保留表结构，旧版本会忽略新表。
- `artifactRepository` 保持原名，避免与工具结果存储的语义混淆。

## 顺序

1. 能力清单与漂移守卫（T1–T2）。
2. Output 迁移、仓储、保留与写入（T3–T5）。
3. Output IPC 与全局搜索接入（T6–T7）。

## 基线

M1 开发前已运行 `npm run test` 并全绿；M1 完成后通过 `npm run typecheck`、`npm run lint:check`、`npm run format:check`、`npm run test`、`npm run check:docs` 与隔离实例验证（如 UI 交互可用）作为交付门禁。
