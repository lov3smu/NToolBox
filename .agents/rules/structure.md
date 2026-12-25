# 目录结构与分层契约

由 `tests/projectStructure.spec.ts` 静态守卫（`npm run check:structure`）。

固定入口与分层如下，新增目录必须先证明现有分层无法承载，并同步更新本文件与 `tests/projectStructure.spec.ts`：

```text
src/
├── main/                 # 主进程：index.ts、ipc/、toolModules/、services/、skills/、ui/、utils/、windows/
├── preload/              # 预加载：index.ts
├── renderer/             # 渲染进程：index.html、splash.html、src/{api,ipc,stores,constants,components/{base,layout,business,electron},composables,router/{routes,guards},types,styles,utils,views/<domain>/{index.vue,module.ts}}
└── shared/               # 跨进程契约：constants/app.ts、ipc.ts 聚合 barrel 与 ipc/ 域契约、各类 normalize*、locales/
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
- 渲染层组件按 `base / layout / business / electron` 分层（判定与反模式见 [components/AGENTS.md](../../src/renderer/src/components/AGENTS.md)）；每个路由页面固定 `views/<domain>/index.vue`，并在同目录 `module.ts` 声明模块 id 与异步视图加载器；导航清单在 `src/shared/toolModules/`，路由由清单与视图模块汇总，不再在 `router/routes.ts` 逐页硬编码（见 [ADR 0002](../../docs/adr/0002-tool-module-registry.md)）。
- 源码、测试、脚本、配置文件全部使用 `.ts`；仅 `bin/*.mjs`（发布 CLI）保留 `.mjs`，`src/main/skills/**/handler.ts` 在构建时转译为 `out/skills/**/handler.js`。
- 主进程工具模块 sidecar 固定在 `src/main/toolModules/<id>.ts`，页面模块清单在 `src/shared/toolModules/<id>.ts`；两者 id 一一对应，页面域 IPC handler 组由模块 sidecar 注册，host 级 handler 保留在 `main/ipc/`。
- IPC 契约按 owner 域拆分在 `src/shared/ipc/{host,module}/<domain>.ts`，跨域事件在 `common.ts`；公共片段类型/聚合器在 `core.ts`，兼容顺序清单在 `compatOrder.ts`，注册表在 `domains.ts`。`src/shared/ipc.ts` 只保留四个聚合导出；域文件只依赖 `core.ts`，禁止互相导入或反向依赖 barrel。
- 运行资源统一放 `resources/`；`out/renderer/assets/` 只是构建输出，不作为源码目录。
- 别名固定：`@/` → `src/renderer/src`，`@shared/` → `src/shared`，`@resources/` → `resources`；禁止新增未登记的全局别名。
- 结构由 `tests/projectStructure.spec.ts` 静态守卫；CI 依次执行 `typecheck`、`lint:check`、`test`。
