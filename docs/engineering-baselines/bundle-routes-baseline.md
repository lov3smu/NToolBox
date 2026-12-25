# BUNDLE-01：Renderer chunk 与路由懒加载基线

> 任务：[BUNDLE-01](../engineering-execution-plan.md)　｜　日期：2026-12-22　｜　状态：已完成（仅基线，未改路由/页面加载行为）　｜　脚本：[bundle-baseline.ts](../../scripts/bundle-baseline.ts)
>
> 本轮只交付 build manifest、chunk 静态闭包和真实路由导航基线；BUNDLE-02（Markdown/MathJax/Highlight 按需加载）与 BUNDLE-03（Office 导出 Skill 核查）未实施。基线为原始字节大小（未 gzip），不是用户网络下载耗时。
>
> 后续：BUNDLE-02 与 BUNDLE-03 已实施，触发条件、测量对比、Office chunk 验证与限制见 [BUNDLE-02/03 实现报告](./bundle-lazy-loading.md)；本文件保留实施前基线。

## 1. 结论摘要

1. 当前 renderer 已有完整的路由级懒加载：全部 **37/37** 个 `src/renderer/src/views/*/index.vue` 都是 manifest 中的 dynamic entry，entry 静态闭包中的页面文件数为 **0**。不需要重复实施路由级拆包。
2. 入口 `index.html` 对应 `assets/index-CAiNoZE9.js`，大小 **1,251,004 B（1,221.7 KiB）**；静态 imports=0，CSS `assets/index32.css` 186.5 KiB；entry 有 **39** 个动态 import 入口。入口 JS 不包含页面 chunk，但体积本身已较大，需结合其中共享代码继续判断，不能仅凭本基线归因。
3. 37 个页面 chunk 合计 **7,082.9 KiB**；体量最大的是 `wechat-formatter`（2,606.7 KiB 页面 + 2,077.4 KiB 静态依赖）、`database`（1,393.9 + 1,188.5 KiB）、`settings`（704.9 + 114.0 KiB）。`markdown` 页面 chunk 仅 64.3 KiB，但有 2,081.3 KiB 静态依赖；`yaml-editor` 页面 125.9 KiB，静态依赖 859.9 KiB。
4. 真实导航（hidden Electron，13 条样本路由）初始只加载 2 个 JS 文件与 1 个页面 chunk（`dashboard`）；访问 13 条路由后累计加载 13/37 个页面 chunk，每条路由均加载了目标页面 chunk，证明 lazy route 在运行期生效。初始到 `/chat`、`/database` 分别新增 12 个 JS 资源，说明这些页面会带出较多共享/静态依赖。
5. 主要依赖中静态体积最大的是 `cynefin`（1,273.9 KiB）、`codemirror`（1,063.9 KiB）、`cytoscape.esm`（950.6 KiB）、`sqlparser`（484.9 KiB）、`common`（340.9 KiB）；Mermaid 核心及其图表 chunk 多标注为 dynamic，其中 `mermaid.core` 1,098.8 KiB、`katex` 472.9 KiB。BUNDLE-02 应先按真实页面/触发条件判断哪些静态依赖属于首屏必需，不要把这些体积简单相加当作首屏负载。

## 2. 环境与方法

### 2.1 环境

| 项 | 值 |
| --- | --- |
| 日期/时区 | 2026-12-22（Asia/Shanghai） |
| 主机 | Linux x86_64，Intel Core i9-9900K（16 逻辑核），30,737MB RAM |
| 运行时 | Node v24.24.0，Electron 41.2.0，NToolBox 1.4.1 |
| 显示/模式 | `DISPLAY=:0`；导航用 hidden Electron、临时 XDG 四目录、动态 CDP 端口 |
| 构建 | `NTB_BUILD_MANIFEST=1 npx electron-vite build`（由脚本执行）；随后正常构建会移除 manifest |

### 2.2 静态 manifest 与动态验证

- [electron.vite.config.ts](../../electron.vite.config.ts) 的 renderer 构建仅在 `NTB_BUILD_MANIFEST=1` 时输出 `.vite/manifest.json`。正常生产构建不生成 manifest；该开关只服务基线。
- [scripts/bundle-baseline.ts](../../scripts/bundle-baseline.ts) 默认先构建再解析 `out/renderer/.vite/manifest.json`；支持 `--no-build`（复用已有 manifest）、`--no-nav`（跳过真实导航）、`--out <path>`（写 JSON）。脚本扫描全部 37 个 view 入口，校验每个都在 manifest 中且为 dynamic entry、且不在 entry 的静态闭包中；随后计算页面 chunk 的大小、静态依赖数量/字节数、动态 import 数量。
- 真实导航在隔离 Electron 中关闭 Network 缓存、加载已构建的 renderer；通过页面中的 Vue Router `push` 访问 13 条样本路径，并用 CDP `Network.requestWillBeSent` 记录 JS 资源请求。初始 `/` 与每次导航后统计新增的 JS 文件和页面 chunk（`src/views/**/index.vue` 对应的 manifest key）。不向 5173 开发实例或数据库容器发请求。
- 大小：manifest 中的文件字节数，KiB=1024B；不是 gzip/brotli 后大小，不是解析/执行耗时。样本导航为固定 13 条代表性路径，不覆盖所有 37 条路由；37/37 的懒加载结论来自 manifest 静态校验。

## 3. Entry 与页面 chunk

### 3.1 入口

| 项 | 结果 |
| --- | --- |
| entry key | `index.html` |
| JS 文件 | `assets/index-CAiNoZE9.js`，1,251,004 B（1,221.7 KiB） |
| CSS | `assets/index32.css`，186.5 KiB |
| entry 静态 imports | 0 |
| 动态 imports | 39 |
| 页面文件进入 entry 静态闭包 | 0 |
| 所有 view 是否 dynamic entry | 37/37 通过，缺失 0 |

### 3.2 37 个页面 chunk（按页面 chunk 大小倒序）

| 页面 | 页面 chunk | 页面 KiB | 静态依赖数 | 静态依赖 KiB | 动态 import 数 |
| --- | --- | ---: | ---: | ---: | ---: |
| `wechat-formatter` | `assets/index-Db6DU5bX.js` | 2606.7 | 11 | 2077.4 | 1 |
| `database` | `assets/index-RwlhKmZE.js` | 1393.9 | 18 | 1188.5 | 1 |
| `settings` | `assets/index-CRZDEfOn.js` | 704.9 | 12 | 114.0 | 0 |
| `chat` | `assets/index-j2gwvvbU.js` | 502.2 | 11 | 65.7 | 0 |
| `terminal` | `assets/index-d2riQuMI.js` | 477.1 | 3 | 30.5 | 0 |
| `redis` | `assets/index-C9dgrRIa.js` | 196.9 | 6 | 29.3 | 0 |
| `yaml-editor` | `assets/index-BbgJvjD_.js` | 125.9 | 7 | 859.9 | 0 |
| `template-center` | `assets/index-DxvrpMv9.js` | 118.2 | 8 | 36.4 | 0 |
| `http-client` | `assets/index-D-1S_0ie.js` | 104.5 | 11 | 58.0 | 0 |
| `password-manager` | `assets/index-SzJASJ2D.js` | 103.5 | 4 | 24.1 | 0 |
| `markdown` | `assets/index-DL7uYc36.js` | 64.3 | 9 | 2081.3 | 0 |
| `cron` | `assets/index-CKxx6pY7.js` | 61.6 | 5 | 27.3 | 0 |
| `json-parser` | `assets/index-jTOVQAQM.js` | 49.7 | 4 | 31.9 | 0 |
| `scheduled-tasks` | `assets/index-D0Qbh8n7.js` | 49.7 | 7 | 65.2 | 0 |
| `market` | `assets/index-BJpkl0o8.js` | 45.3 | 5 | 59.2 | 0 |
| `image-hosting` | `assets/index-_XdUFTas.js` | 39.2 | 6 | 41.3 | 0 |
| `clipboard` | `assets/index-DoaHRMNp.js` | 38.7 | 5 | 29.4 | 0 |
| `plugin-module` | `assets/index-3RGY4IKl.js` | 36.6 | 3 | 18.1 | 0 |
| `profiles` | `assets/index-fG_pHc5j.js` | 35.8 | 4 | 30.9 | 0 |
| `dashboard` | `assets/index-C0qfsIyB.js` | 31.7 | 0 | 0.0 | 0 |
| `automation` | `assets/index-aZA5qjSx.js` | 30.2 | 3 | 22.2 | 0 |
| `image-viewer` | `assets/index-BAFRN7Dy.js` | 29.2 | 4 | 22.5 | 0 |
| `sql-generator` | `assets/index-DuQkn0m9.js` | 25.9 | 9 | 92.6 | 0 |
| `unix-timestamp` | `assets/index-YEqGAV15.js` | 24.7 | 2 | 18.2 | 0 |
| `recipes` | `assets/index-Bu65kzfv.js` | 23.1 | 5 | 29.0 | 0 |
| `staging` | `assets/index-Dvfbtppr.js` | 21.0 | 4 | 27.6 | 0 |
| `memory` | `assets/index-uOn2-uty.js` | 18.7 | 4 | 24.4 | 0 |
| `html-viewer` | `assets/index-CpkZLGcK.js` | 18.6 | 3 | 18.0 | 0 |
| `system-tools` | `assets/index-CpwJcbuU.js` | 18.4 | 3 | 20.5 | 0 |
| `activity` | `assets/index-Cn8RgVUo.js` | 17.6 | 1 | 14.8 | 0 |
| `regex-tester` | `assets/index-Q_AanTas.js` | 15.2 | 3 | 18.8 | 0 |
| `help` | `assets/index-B6lw2UNf.js` | 14.3 | 1 | 14.8 | 0 |
| `codec` | `assets/index-D41DJPfE.js` | 12.7 | 2 | 18.2 | 0 |
| `text-diff` | `assets/index-CrwUjkpY.js` | 10.9 | 3 | 18.8 | 0 |
| `text-toolbox` | `assets/index-w7aHRxFm.js` | 7.7 | 2 | 18.2 | 0 |
| `plugin-modules` | `assets/index-CeBUpN7a.js` | 5.8 | 2 | 17.0 | 0 |
| `file-manager` | `assets/index-aLQq18s0.js` | 2.5 | 7 | 88.1 | 0 |

> 静态依赖字节是该页面 chunk 的静态依赖闭包（不含 entry），可与页面 chunk 相加得到该路由 chunk 的原始体积；多个页面会共享同一 chunk，不能将各页相加当成总下载量。

### 3.3 主要依赖 chunk（排除 entry 与页面 chunk，前 15）

| 文件 | KiB | 引入形态 | manifest key |
| --- | ---: | --- | --- |
| `assets/cynefin-OW5HDTMX-BUDgdKJm.js` | 1273.9 | 静态 | `_cynefin-OW5HDTMX-BUDgdKJm.js` |
| `assets/mermaid.core-CP9vxbvX.js` | 1098.8 | 动态 | `_mermaid.core-CP9vxbvX.js` |
| `assets/codemirror-CAejnd5i.js` | 1063.9 | 静态 | `_codemirror-CAejnd5i.js` |
| `assets/cytoscape.esm-XhM8JIrU.js` | 950.6 | 静态 | `_cytoscape.esm-XhM8JIrU.js` |
| `assets/sqlparser-DWuFOHR0.js` | 484.9 | 静态 | `_sqlparser-DWuFOHR0.js` |
| `assets/katex-CqNtglxf.js` | 472.9 | 动态 | `../../node_modules/katex/dist/katex.mjs` |
| `assets/architectureDiagram-5GKGNRK7-5luACwIt.js` | 413.5 | 动态 | `../../node_modules/mermaid/dist/chunks/mermaid.core/architectureDiagram-5GKGNRK7.mjs` |
| `assets/common-CChSf5A8.js` | 340.9 | 静态 | `_common-CChSf5A8.js` |
| `assets/swimlanes-42K2YHIH-Div0Au25.js` | 291.8 | 动态 | `../../node_modules/mermaid/dist/chunks/mermaid.core/swimlanes-42K2YHIH.mjs` |
| `assets/cose-bilkent-JH36ORCC-BaIcIf30.js` | 209.7 | 动态 | `../../node_modules/mermaid/dist/chunks/mermaid.core/cose-bilkent-JH36ORCC.mjs` |
| `assets/sequenceDiagram-WJ2MYXX4-1e_6BRc2.js` | 197.1 | 动态 | `../../node_modules/mermaid/dist/chunks/mermaid.core/sequenceDiagram-WJ2MYXX4.mjs` |
| `assets/markdownEditor-DMgc2NQB.js` | 142.7 | 静态 | `_markdownEditor-DMgc2NQB.js` |
| `assets/c4Diagram-7LVT6UL2-Dfc43L-X.js` | 108.6 | 动态 | `../../node_modules/mermaid/dist/chunks/mermaid.core/c4Diagram-7LVT6UL2.mjs` |
| `assets/flowDiagram-HODETNUW-CIX3sGRC.js` | 102.9 | 动态 | `_flowDiagram-HODETNUW-CIX3sGRC.js` |
| `assets/ganttDiagram-EL5Y4UJY-CnZ_exG7.js` | 96.0 | 动态 | `../../node_modules/mermaid/dist/chunks/mermaid.core/ganttDiagram-EL5Y4UJY.mjs` |

## 4. 真实路由导航

初始资源：`assets/index-CAiNoZE9.js`、`assets/index-C0qfsIyB.js`（入口 + 初始 `dashboard` 页面 chunk），共 2 个 JS；初始页面 chunk 为 1/37。

| 路径 | 结果 | 新增页面 chunk | 新增 JS 数 |
| --- | --- | --- | ---: |
| `/` | 通过 | 无 | 0 |
| `/chat` | 通过 | `src/views/chat/index.vue` | 12 |
| `/database` | 通过 | `src/views/database/index.vue` | 12 |
| `/file-manager` | 通过 | `src/views/file-manager/index.vue` | 2 |
| `/http-client` | 通过 | `src/views/http-client/index.vue` | 2 |
| `/markdown-editor` | 通过 | `src/views/markdown/index.vue` | 4 |
| `/settings` | 通过 | `src/views/settings/index.vue` | 5 |
| `/sql-generator` | 通过 | `src/views/sql-generator/index.vue` | 1 |
| `/template-center` | 通过 | `src/views/template-center/index.vue` | 1 |
| `/terminal` | 通过 | `src/views/terminal/index.vue` | 1 |
| `/wechat-formatter` | 通过 | `src/views/wechat-formatter/index.vue` | 1 |
| `/plugin-modules` | 通过 | `src/views/plugin-modules/index.vue` | 1 |
| `/help/plugin-development` | 通过 | `src/views/help/index.vue` | 1 |

导航完成后累计加载 13/37 个页面 chunk；每条样本路径都成功进入目标路由且加载了对应页面 chunk。`/chat`、`/database` 的新增 JS 较多（各 12），包含页面 chunk 及其静态/关联依赖；具体每个依赖的归属可由 manifest 静态闭包继续追踪。没有发现 entry 中夹带页面的情况。

## 5. 限制与后续

- 基线没有改任何路由、组件加载或 chunk 拆分策略；唯一构建改动是为测量而加的环境变量开关。BUNDLE-01 只提供“现有懒加载与体积”的底稿，未设定 chunk 下降目标，也不替代 BUNDLE-02/03 的实现评审。
- 大小为原始文件字节，未计算 gzip/brotli、执行/解析耗时、缓存命中或首屏实际下载路径；真实导航样本为固定 13 条路径，Vue Router 跳转在同一隔离实例内完成，不等同于冷启动直达每个路由或带真实网络延迟的体验。
- 脚本未做加载失败注入；本基线不覆盖“加载失败给出可恢复错误”的 UX，该项应在 BUNDLE-02/03 或后续评审处理。Mermaid 已有动态 import，但 `markdown`/`wechat-formatter` 仍带大量静态依赖；仅凭 chunk report 不足以判定哪些是首屏必需，需在 BUNDLE-02 用真实触发路径验证。
- `manifest` 只在 `NTB_BUILD_MANIFEST=1` 时输出；最终正常构建应确认 `out/renderer/.vite/manifest.json` 不存在。脚本/报告不是 CI bundle-size 门禁。
- 复现：`npm run bench:bundle`（默认会构建；加 `--no-build` 可复用已有 manifest）；真实导航依赖当前构建产物和可用的 DISPLAY，本次环境为 `DISPLAY=:0`、hidden 窗口。
