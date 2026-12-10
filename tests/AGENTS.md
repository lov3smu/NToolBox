# tests/ 编写约定

全量门禁与隔离 UI 验证协议见 [.agents/rules/testing.md](../.agents/rules/testing.md)；本文件是 `tests/` 的就近版本。

## 放置

- 模块测试与被测源码同目录：`src/**/*.spec.ts`；跨模块集成测试与 fixtures 放 `tests/`
- 文件命名：被测域名 + `.spec.ts`（如 `ipcContract.spec.ts`、`config.spec.ts`）

## 环境与约束

- vitest node 环境（`vitest.config.ts`），无 electron mock——主进程模块禁止在 import 时访问 `electron` 的 `app`
- `src/shared/*.ts` 的 `normalize*` 必须有单元测试
- 契约守卫：`tests/ipcContract.spec.ts`（channel/method/handler 齐全、通道唯一）、`tests/ipcRegistration.spec.ts`（注册完整性）、`tests/i18n.spec.ts`（t() 键与 en-US 词条/占位符一致）、`tests/projectStructure.spec.ts`（目录契约）、`tests/componentLayers.spec.ts`（组件四层）、`tests/sharedControls.spec.ts`（模板原生控件禁令）、`tests/modalDismissal.spec.ts`（弹窗关闭行为）
- 文档计数：`scripts/check-doc-counts.ts` 校验 README ×2、根 AGENTS.md 与本目录文档中的测试计数标记；测试数变化后 `npm run check:docs -- --update` 同步

## 本目录的特殊套件

- `npm run test:e2e`：CDP 冒烟（路由 + 5 条真实业务流），要求先 `npm run build` 产出 `out/`
- `npm run eval`：`src/shared/agentEval.spec.ts` Agent 评测基线（8 固定场景 + 阈值断言）
- 结构守卫脚本由 `npm run check:structure` 单独执行（即 projectStructure.spec）

## 验收习惯

- 交付前完整 `npm run test` 全绿；UI 改动跑隔离实例（独立端口 + 四个 XDG 目录 + CDP 截图，宽/窄窗 × 明暗主题），不干扰 5173 与数据库容器；结束后按 PGID 终止并清理
- 数据库功能用一次性容器验证
