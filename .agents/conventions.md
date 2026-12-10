# 代码与文档风格约定

适用于全仓的编码风格、命名与文档维护方式。禁止事项见 [constraints.md](./constraints.md)，按模块的流程规则见 [rules/](./rules/)。

## 技术栈

- Electron + Vue 3 + electron-vite + **TypeScript**（renderer / shared / preload / main / tests / scripts 已全量 TS；`src/main/skills/**/handler.ts` 在构建时转译为 `out/skills/**/handler.js`；`bin/*.mjs` 为发布用 CLI 入口保留 `.mjs`；`npm run typecheck` 必须通过，禁止新增 `@ts-nocheck`）
- 样式：全局层纯 CSS + CSS 变量；工具层 SCSS（`_variables.scss` / `_mixins.scss`）；业务组件 `<style scoped lang="scss">`；base / layout 组件 CSS Modules（`.module.scss`）；构建期使用 Sass
- 测试：vitest（node 环境；模块测试 `src/**/*.spec.ts`，集成测试 `tests/`；约定见 [tests/AGENTS.md](../tests/AGENTS.md)）
- 包管理：npm；不引入 pnpm/yarn workspace

## 格式化（Prettier）

配置见 `.prettierrc`，作用于 `src/**/*.{js,vue,ts,json,css,scss,html}`、`tests/**/*.ts`、`scripts/**/*.ts` 与根级 `*.ts`：

- 单引号、无分号、2 空格缩进、无尾逗号、行宽 120
- Vue SFC 的 `<script>` / `<style>` 内容不做额外缩进（`vueIndentScriptAndStyle: false`）
- 格式化由 `npm run format` 写入、`npm run format:check` 校验；不要手写与 Prettier 冲突的换行

## 静态检查（ESLint flat config）

配置见 `eslint.config.ts`（TypeScript，经 jiti 加载），由 `@eslint/js` recommended、`eslint-plugin-vue` flat/recommended 与 `eslint-config-prettier` 组合：

- 检查范围为 `src`、`tests`、`scripts` 下的 `.ts` 与 `.vue` 文件；`bin/*.mjs` 为发布入口，由 `node --check` 与运行时验证兜底
- 基线规则均为 warn（不阻断构建，但新增代码不得留存量）：`no-unused-vars`、`prefer-const`、`no-var`、`eqeqeq`（`== null` 例外）、`no-multiple-empty-lines`（最多 1 行空行）
- 项目豁免：允许单词组件名、允许 `v-html`（内容必须自行净化）、不强制 prop 默认值、允许保留组件名
- 全局变量白名单仅含 browser / Node / Electron 常用项；使用新的全局对象前先登记，不依赖隐式全局
- 提交前必须通过：`npm run lint:check`、`npm run format:check`、`npm run typecheck`、`npm run test`

## 模块与导入

- 主进程为 ESM；`electron.vite.config.ts` 同为 ESM，改动时不得混用 `import` / `require`
- 主进程引用共享契约用相对路径（`../../shared/xxx`，不带 `.js` 后缀）；渲染层用别名 `@/`（`src/renderer/src`）、`@shared`（`src/shared`）与 `@resources`（`resources`），不写深层相对路径
- 渲染层禁止导入 `node:*` 模块；路径拼接用 `utils/path.ts` 的 `joinPath`
- 组合式函数放 `composables/`，经 `composables/index.ts` 汇总导出（`useConfig`、`useToast` 等），页面按 barrel 导入
- 跨进程共享的枚举、默认值、`normalizeXxx` 只放 `src/shared/`（见下文命名规则），禁止主进程与渲染层各维护一份
- 渲染层配置异步加载：`useConfig` 初始值为 `null`，加载完成前所有嵌套读取必须用可选链（如 `config.value?.app?.recent_tools_limit`）并给出默认值；禁止直接解引用 `config.value.app / .database / .ai`——首屏渲染异常会中断路由过渡链，导致整窗空白
- 界面文案一律经 `t()` 获取（键为中文原文，见 [rules/i18n.md](./rules/i18n.md)），组件模板与脚本中不散落硬编码可见文案

## 注释与日志

- 默认不写注释；仅在「为什么」不显然时写一行（隐藏约束、时序依赖、平台差异、旧配置兼容）
- 不写解释「代码在做什么」的注释，也不写关联当前任务或提交的注释
- 禁止遗留 `console.log` 调试日志；主进程日志统一走 `electron-log`（`src/main/utils/logger.ts`），需用户感知的结果用 Toast / 通知
- ESLint 未启用 `no-console`（构建脚本允许输出），业务代码仍受上述约束

## 实现边界

- 不做超出任务范围的重构；不为假设的未来需求添加抽象、兼容垫片或开关
- 优先修改现有文件，不因小改动新增模块；同一逻辑出现第三次之前不急于抽象
- 新增第三方依赖需先说明理由并征得同意（见 [constraints.md](./constraints.md#依赖管理)）

## 大文件拆分

- 目标：`src/` 下代码文件（不含 `src/shared/locales/en-US/` 语言字典与测试）保持在 1000 行以内；模板占比极高的 SFC（如 Chat.vue，模板 1000+ 行）允许例外，但脚本必须抽净、模板逐字节不动
- 零行为变化：拆分只移动代码不改逻辑；模板与 CSS 拆分前后 sha256 必须一致；迁移后核对模板绑定集合零缺失、导出/返回对象键名与顺序不变
- Vue SFC：保留模板 + `defineProps/defineEmits` + 解构；逻辑迁入同名目录 `useXxx.ts` 组合式与纯函数模块（`views/chat/composables/`、`components/business/sql-editor/`、`views/database/query/`）；scoped 样式外链为 `<style scoped lang="scss" src="./<dir>/styles/x.scss">`，base / layout 组件改用同名 `.module.scss` + `$style` 绑定；无 scoped 块就不要新建
- CSS 聚合器：聚合文件只含 `@import`；子文件按顶层注释边界切分，`@scope (…)` 在每块内各自重新包裹，顶层 `@keyframes` 与页宽规则留在聚合器
- 巨型 JS 状态工厂：拆为域工厂 `createXxxState(deps)` 返回绑定对象、根文件解构；后声明的绑定用延迟 thunk 传入（规避 TDZ），跨域可变运行态用 `io` 对象注入（`views/settings/state/`、database `useTabs/`、`useTableOps/`）
- 主进程超大服务：原文件变 1–20 行 re-export 门面 + 同名目录子模块（`agent/memory/`、`extensions/skills/`、`extensions/mcp/`、`skills/builtin/file-ops/`）；`foo.ts` 与 `foo/` 可共存，Node/Vite 文件解析优先于目录，importers 无需改动；依赖方向单向、禁止循环
- 拆分后必须通过 eslint、prettier、相关 vitest 套件与 `npx electron-vite build`（构建能捕获测试覆盖不到的渲染层导入错误）；收尾跑全量 `npm test`、`lint:check`、`format:check` 与隔离 UI 验证（见 [rules/testing.md](./rules/testing.md)）

## 命名

| 对象        | 规则                            | 示例                                           |
| ----------- | ------------------------------- | ---------------------------------------------- |
| 组件文件    | PascalCase.vue                  | `ImageHostSettingsPanel.vue`                   |
| 组合式函数  | useXxx.ts（经 barrel 导出）     | `useConnectionActions.ts`                      |
| 共享契约    | src/shared/小驼峰.js            | `aiBehavior.ts`、`pluginBundle.ts`             |
| 共享常量    | SCREAMING_SNAKE                 | `IMAGE_HOST_PROVIDERS`、`AUTO_SAVE_KINDS`      |
| 归一化函数  | normalizeXxx                    | `normalizeImageHostSettings`                   |
| IPC 通道    | 小写冒号域分隔                  | `db:query`（见 `shared/ipc.ts`）               |
| i18n 文案键 | 中文原文整句（占位符 `{name}`） | `t('备份完成')`、`t('{name} 已备份到 {file}')` |
| CSS 类      | 全局类 kebab-case；CSS Module camelCase | `.ihs-field`、`.setting-row` / `styles.titleBar` |
| 设计 token  | `--域-名称`                     | `--accent-color`、`--surface-muted`            |
| 测试文件    | 被测域名.spec.ts                | `ipcContract.spec.ts`、`config.spec.ts`        |

- 跨进程共用的枚举、选项、默认值与 `normalizeXxx` 纯函数一律放 `src/shared/`，由配置归一化与渲染层共同引用，禁止在主进程/渲染层各维护一份。
- 同一个共享模块的常量与归一化函数同文件导出（如 `shared/notifications.ts` 提供 `NOTIFICATION_ITEMS` + `normalizeNotificationConfig`），不拆两份清单。
- 常量分层：跨进程应用常量统一放 `src/shared/constants/app.ts`（应用标识、更新间隔、配置枚举/范围）；渲染层 UI 尺寸与图标常量统一放 `src/renderer/src/constants/`；领域常量与 `normalizeXxx` 保持在领域模块，不搬进全局清单。

## Git

- 提交信息：`type(scope): 中文描述`，type 取 `feat / fix / docs / style / refactor / test / chore`
- 硬性红线（不主动 commit、`--no-verify`、force push）见 [constraints.md](./constraints.md#git-红线)；合并冲突必须手动解决，禁止丢弃他人改动

## 文档维护

- 根 `AGENTS.md` 是规范总纲与路由索引，只保留命令、架构树与索引，不复述细则；细则按下述分层放置，同一规则只写一份：
  - 全局代码/文档风格 → `.agents/conventions.md`（本文件）
  - 禁止事项与硬性约束 → `.agents/constraints.md`
  - 跨模块流程规则 → `.agents/rules/<domain>.md`
  - 单一子模块特有条文 → 该子目录的 `AGENTS.md`（就近生效，如 `src/main/skills/AGENTS.md`）
- `README.md` / `README.en.md` 为手工维护的外宣文档：允许手工对齐的表格与目录树，**不要对其运行 Prettier 格式化**，只保持与事实同步
- 文档中的测试计数（「244 个测试文件 / 1708 项」「(244 files, 1708 cases)」等标记）由 `npm run check:docs` 校验；测试数变化后运行 `npm run check:docs -- --update` 自动同步全部标记位置，不要手改
- 文档间引用使用相对路径链接；章节引用优先给链接而非裸编号，避免重组后编号漂移
