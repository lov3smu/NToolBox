# 目录结构与分层契约

由 `tests/projectStructure.spec.ts` 静态守卫（`npm run check:structure`）。

固定入口与分层如下，新增目录必须先证明现有分层无法承载，并同步更新本文件与 `tests/projectStructure.spec.ts`：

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
- 渲染层组件按 `base / layout / business / electron` 分层（判定与反模式见 [components/AGENTS.md](../../src/renderer/src/components/AGENTS.md)）；每个路由页面固定 `views/<domain>/index.vue`，跨页面通用能力放 `composables/` 或 `api/`。
- 源码、测试、脚本、配置文件全部使用 `.ts`；仅 `bin/*.mjs`（发布 CLI）保留 `.mjs`，`src/main/skills/**/handler.ts` 在构建时转译为 `out/skills/**/handler.js`。
- 运行资源统一放 `resources/`；`out/renderer/assets/` 只是构建输出，不作为源码目录。
- 别名固定：`@/` → `src/renderer/src`，`@shared/` → `src/shared`，`@resources/` → `resources`；禁止新增未登记的全局别名。
- 结构由 `tests/projectStructure.spec.ts` 静态守卫；CI 依次执行 `typecheck`、`lint:check`、`test`。
