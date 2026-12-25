# BUNDLE-02 / BUNDLE-03：Markdown、MathJax、Highlight 与 Office Skill 按需加载

> 日期：2026-12-22　｜　任务：BUNDLE-02（Markdown/MathJax/Highlight 按需加载）、BUNDLE-03（Office 导出 Skill 按需加载）　｜　基线：[BUNDLE-01 报告](./bundle-routes-baseline.md)

## 1. 范围与结果摘要

- BUNDLE-02：`marked`、`DOMPurify`、`highlight.js/lib/common` 与 `mathjax-full` 全部从 renderer 静态闭包移出，改为在第一次实际渲染/转换时动态 import；同一模块保留加载失败后的重试，页面显示加载/失败/重试状态并在可行处保留上一份内容或降级文本。
- BUNDLE-03：`docx`、`pptxgenjs`、`exceljs` 原先由 Office skill registry 在 main 入口静态 import 并触发顶层 `require`；现改为 registry 内的首次调用懒加载，main 入口不再包含三个 require，生成三个独立 handler chunk。
- 验证口径：`NTB_BUILD_MANIFEST=1` 测量构建的 manifest、静态闭包和真实路由导航，加模块级 import mock 测试、构建产物检查与逐 chunk 执行。最终正常构建不保留测量用 manifest。

## 2. BUNDLE-02 测量结果

### 2.1 入口与路由 chunk

| 指标 | BUNDLE-01 基线 | BUNDLE-02 后 | 变化 |
| --- | ---: | ---: | ---: |
| renderer entry JS | 1,251,004 B | 1,251,756 B | +752 B |
| entry CSS | 186.5 KiB | 188.2 KiB | +1.7 KiB |
| 37 个页面 chunk 合计 | 7,082.9 KiB | 4,630.0 KiB | −2,452.9 KiB（−34.6%） |
| 页面动态入口 | 37/37 | 37/37 | 不变；entry 静态闭包页面文件 0 |

真实隔离导航仍为：初始 2 个 JS 资源、1/37 个页面 chunk；13 条样本路由完成后累计 13/37 个页面 chunk，所有样本均到达目标路由。`/markdown-editor` 的新增 JS 资源由 4 个降为 2 个；`/wechat-formatter` 的页面主体不再承载 MathJax。

### 2.2 重点页面的页面 chunk 与静态依赖

| 页面 | 基线 页面/静态依赖（KiB） | 现在 页面/静态依赖（KiB） | 页面+静态闭包变化 |
| --- | ---: | ---: | ---: |
| markdown | 64.3 / 2,081.3 | 66.4 / 1,127.9 | 2,145.6 → 1,194.3（−951.3，−44.3%） |
| wechat-formatter | 2,606.7 / 2,077.4 | 145.3 / 1,124.0 | 4,684.1 → 1,269.3（−3,414.8，−72.9%） |
| yaml-editor | 125.9 / 859.9 | 128.4 / 34.1 | 985.8 → 162.5（−823.3，−83.5%） |

markdown/wechat 页面剩余的约 1,1xx KiB 静态依赖主要是 CodeMirror（1,063.9 KiB），并不属于 BUNDLE-02 的 Markdown/MathJax/Highlight 范围；本轮没有把 CodeMirror 改为异步。页面尺寸的下降主要来自 MathJax 从微信排版页主体移出，Markdown/Highlight 则显著降低了两个工具页的额外静态依赖。

### 2.3 重依赖的异步 chunk

- `marked`：63.0 KiB；`DOMPurify`：66.0 KiB；`highlight.js/lib/common`：340.9 KiB，均由入口的 `dynamicImports` 或相关页面模块的 `dynamicImports` 引用，不在 app shell 或无关页面的静态闭包。
- MathJax 主要异步块：`svg` 1,470.7 KiB、`AllPackages` 367.5 KiB、`html` 88.6 KiB、`liteAdaptor` 44.5 KiB。微信排版页的 manifest 记录含 `mathjax.js`、`tex`、`svg`、`liteAdaptor`、`html`、`AllPackages` 等动态入口。
- `src/renderer/src/utils/wechatMarkdown.ts` 原先仍静态 import `marked`/`DOMPurify`，本轮一并改为共享的第一次使用时加载；至此 renderer `src` 中不再有这四个库的静态 import。

### 2.4 触发条件与失败降级

| 功能 | 首次加载触发 | 失败与重试 |
| --- | --- | --- |
| Markdown 解析/净化 | 首次 `renderMarkdownPreview`、`renderWechatMarkdown`、行内/脚注 Markdown 渲染；仅 import 工具模块不加载 | `markdownEditor` 的解析 Promise 在 reject 后清空，调用方可重试；Markdown 预览页显示错误与重试，保留上一份预览；微信排版保留降级文本/错误状态 |
| 代码高亮 | 首次实际需要高亮的 `decorateMarkdownPreview`（存在未高亮 `pre code`）或 YAML `highlight()` | `highlight.js` Promise 在 reject 后清空；Markdown 可重试，YAML 状态栏显示“加载失败”与“重试”，并用转义文本兜底；加载期间显示“正在加载…” |
| MathJax | 首次非空公式转换 `renderMathToSvg`；空输入直接返回，不加载 | 首次加载失败清空 Promise，可重试；转换失败显示 `buildMathFallbackHtml` 的转义文本并标记渲染失败，文章其余内容仍可见 |
| 微信排版依赖 | 首次实际渲染文章/脚注时加载 `marked`、`DOMPurify`；公式出现时才加载 MathJax；默认不预取 | 页面显示加载/失败状态并可重试；解析或净化失败用转义原文兜底，失败 Promise 可再次尝试 |

测试覆盖：

- 新增 `markdownEditor.spec.ts`（5 例：模块 import 不加载、首次加载/重试、净化 hooks、无代码块不加载 highlight、代码块高亮加载/重试）、`wechatMath.spec.ts`（5 例）、`wechatMath.lazy.spec.ts`（5 例）、`wechatFormatter.spec.ts`（1 例）、`yamlEditorUtils.spec.ts`（4 例），共 5 个文件 20 例。
- 本轮又补 `wechatMarkdown.lazy.spec.ts`（3 例：import 不加载、chunk 失败后恢复并保持净化/链接 hooks、脚注中的行内 Markdown），并入同一组测试。
- 实际渲染测试用真实 `marked`/`DOMPurify`/highlight/MathJax 输出，mock 只用于计数和注入 import 失败。

## 3. BUNDLE-03 实现结果

- 原状：`src/main/skills/builtin/registry.ts` 静态 import `word/handler`、`ppt/handler`、`excel/handler`，导致 main 入口在启动时执行 `require("docx")`、`require("pptxgenjs")`、`require("exceljs")`，三套 Office 依赖并非按需。
- 实现：registry 新增本地 `lazyHandler(loader)` 包装（缓存已加载 handler、合并并发调用、失败清空 Promise、检查导出为函数），`word`/`ppt`/`excel` 三个条目改为 `() => import('./<name>/handler.js')`；其它内置 handler 保持静态，以免改变共享模块实例。未新增 IPC/工具清单条目、未改 skill schema、未移动 `package.json` 依赖。
- 构建结果：`out/main/index.js` 不再包含三个库的 require；生成 `out/main/chunks/handler-Bj1Srf-I.js`（2,414 B，`require("docx")`）、`handler-DcNr3YSz.js`（2,161 B，`require("pptxgenjs")`）、`handler-DPHDc1W6.js`（2,179 B，`require("exceljs")`）。`out/**/*` 打包规则已包含 `out/main/chunks`，无需新增打包配置。
- 运行验证：现有 `builtinHandlerRegistry.spec.ts`（2 例，含 word 经 registry 生成 docx）通过；另在构建后以 Node 直接加载三个生成的 chunk，调用 handler 生成真实 `.docx`（9,565 B）、`.pptx`（51,447 B）、`.xlsx`（7,316 B），均 `success=true` 且文件头为 `PK`。这是构建产物级验证，不等于安装包/所有平台端到端测试。
- 启动归因：final main entry 为 1,689,168 B（相邻旧构建 1,693,054 B）；entry 减小与三库不再启动即 require 同向，但本轮同时包含 START-02 主进程顺序调整与其它改动，启动收益不能全部归给 BUNDLE-03。三库改为首次调用才加载是确定的行为边界。

## 4. 验证与边界

- 全量测试最终为 **331 文件 / 2219 用例**；BUNDLE 新增测试与既有相关测试均通过。`npm run test:e2e` 通过（路由、设置、插件生命周期与业务流）；最终常规 `electron-vite build` 成功且不保留 `out/renderer/.vite/manifest.json`。
- 未做真实用户网络/设备上的耗时或 gzip 对比，也未对首屏 JS 做吞吐/执行时间基准；本报告是字节、manifest 静态闭包、真实路由网络请求和单测级触发验证。测量构建产生的 manifest 仅用于测量。
- 未改变离线可用性、HTML 净化规则、链接/复选框 hook 或渲染输出；Markdown/WeChat 的第一份内容在异步库加载完成前可能稍晚出现，已有 loading/error 状态。
- 残留：markdown/wechat 页面的 CodeMirror 仍为静态依赖；这不是本轮重依赖范围。MathJax 的首次公式渲染仍有不可避免的下载/初始化时间，本轮只保证它不进入其它页面和 app shell。
