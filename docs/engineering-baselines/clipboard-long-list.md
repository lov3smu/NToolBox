# LIST-02：Clipboard 长列表优化（取消 300 条上限）

> 任务：LIST-02（2026-12-22 按产品指示重新打开）　｜　实施/复测日期：2026-12-22　｜　状态：已完成　｜　前置基线：[LIST-01 列表基线](./list-baseline.md)　｜　计划：[工程执行任务清单](../engineering-execution-plan.md)

## 1. 结论摘要

1. **取消 Clipboard 的 300 条配置上限。** 保留条数仍由设置控制，但默认 120、最小 50，取消原固定档位与 300 条上限，安全整数范围内任意整数均可配置。设置页改为无 `max` 的数字输入；非法草稿不会保存，失焦后恢复已保存值；配置校验、同步、旧 JSON 导入、SQLite 加载和裁剪都按新范围执行。
2. **超过 300 条的配置现在真正加载和裁剪。** 历史仓储省略 `limit` 时默认页大小仍为 300，但显式 `limit` 不再被 300 截断；隔离基线用 1,000/10,000 条旧 JSON 历史验证了导入、完整加载、展示和搜索。
3. **Clipboard 改为 120 条分段渲染窗口。** 初始只挂载最新 120 条，底部“显示更多（剩余 N 条）”每次追加 120 条；搜索、类型筛选、计数和全选覆盖完整历史，搜索或筛选变化时窗口重置为 120，clipboard 状态刷新保留当前窗口。全选仍作用于**当前筛选结果的全部条目（包括未渲染项）**，并在批量栏可见地说明范围。
4. **长历史 DOM 不再线性增长，但主进程和 JS 堆仍随历史总量增长。** 300/1,000/10,000 条时初始 DOM 均约 4,275 个节点、120 个列表项；10,000 条时历史 IPC p95 为 47.9ms（响应 1,860,027 bytes）、预热挂载 p95 为 207.7ms、搜索 p95 为 29.6ms、全选 10,000 条为 79.7ms、GC 后 JS 堆为 20.4MB。
5. **不作为已完成能力宣称：** 主进程仍是全量 IPC/变更推送，未做服务端分页或搜索；批量置顶/删除仍逐个 id 调用 IPC；窗口是手动追加，不是虚拟滚动、自动加载或 DOM 复用；超过 10,000 条、图片型历史、真实用户数据和极端配置值未测。

## 2. 需求变化与范围

### 2.1 从关闭到重新打开

LIST-01（2026-12-17）在“配置上限为 300 条”的前提下测得读取、搜索、全选和挂载都可接受，因此 LIST-02 当时以“无需虚拟化/分页”关闭。2026-12-22 产品指示**取消 300 限制**，LIST-02 重新打开；原 300 条结论保留为历史基线，不再代表当前允许规模。

本次把“取消 300 限制”实现为：**保留用户可配置的保留条数，移除 300 条这个固定上限**。默认 120 条、最小 50 条；不提供“完全关闭按条数保留”的 0/不限制选项。按天 retention、图片容量上限、持久化开关和置顶例外均未改变。

### 2.2 范围内与范围外

- 范围内：共享配置常量/校验/归一化、设置页输入与自动保存、旧 JSON 导入与 SQLite 加载/裁剪、Clipboard 页面渲染窗口与全选范围、相关测试、隔离 UI 验证、基线与文档。
- 范围外：新增 IPC 契约、SQLite 迁移/schema 修改、新依赖、服务端搜索/分页、批量 IPC、虚拟滚动、新的 retention 日期策略或图片容量策略。

## 3. 实现

### 3.1 配置、校验与设置 UI

- `src/shared/clipboardSettings.ts`：
  - 保留默认值 120 和最小 50（`CLIPBOARD_HISTORY_MIN_ENTRIES = 50`）；新增 `CLIPBOARD_HISTORY_PRESET_LIMITS = [50, 120, 200, 300, 500, 1000, 2000, 5000]` 作为 UI 常用值提示。旧导出 `CLIPBOARD_HISTORY_LIMITS` 保留为这些预设的兼容别名，不再用于限制合法值。
  - `isValidClipboardHistoryLimit` 只接受 `number`、安全整数且 ≥50，没有产品上限；`parseClipboardHistoryLimit` 在归一化/UI 草稿路径兼容十进制字符串，拒绝空串、小数、负数、非安全整数、`NaN`/`Infinity`、布尔和对象；`normalizeClipboardHistoryConfig` 对非法值回退默认 120。
  - `src/main/services/config/configValidation.ts` 的 `clipboard_history.max_entries` 改用同一范围校验；错误键和提示文本不变。
- 设置页“通用 → 保留条数”从固定选项 `AppSelect` 改为 `AppInput type="number"`，`min=50`、`step=1`、无 `max`；显示“最少保留 50 条，可输入任意整数”和常用值提示。`preferencesState` 分离已保存值与输入草稿：合法整数才同步到已保存值并触发自动保存；清空/非法输入不写入配置，失焦时恢复已保存值；外部配置刷新和外部合并会同步刷新显示。关闭“剪贴板历史持久化”时输入仍禁用。
- 既有设置根状态返回 key 和顺序未变（`clipboardLimitOptions`/`clipboardMaxEntriesModel` 仍保留），未新增设置 key。

### 3.2 主进程加载与裁剪

- `src/main/services/sqlite/clipboardRepository.ts` 的 `listClipboardEntries` 仍以 300 作为**省略 `limit` 时的默认页大小**，但 `resolvePage` 的最大值改为 `Number.MAX_SAFE_INTEGER`，显式 `limit` 不再有 300 截断。`offset`、排序、置顶、图片不存入 `payload` 等既有行为不变。
- `loadClipboardEntries(settings.max_entries)`、`initClipboardHistory`、旧 JSON 导入后的 `trimHistory`、`pruneClipboardEntries` 与图片容量限制都按配置条数工作；未修改 SQLite schema、IPC channel/contract、同步策略或 retention 日期策略。
- 新增测试覆盖 1,000 条加载、默认 300 分页、offset 分页、按 600/400 条裁剪并保留置顶记录；隔离基线以 10,000 条历史实际走通了旧 JSON 导入和加载。

### 3.3 Renderer 长列表窗口

- `useClipboardHistory.ts` 导出 `CLIPBOARD_RENDER_BATCH = 120`，新增 `renderedEntries`、`hasMoreEntries`、`remainingEntriesCount`、`showMoreEntries`；`visibleEntries` 仍是完整过滤/搜索/排序结果，`renderedEntries` 只是 `slice(0, renderLimit)` 的 DOM 窗口，不裁剪数据或选中集合。
- 初始窗口 120 条；“显示更多（剩余 N 条）”每次追加 120 条，显示完全部后按钮消失。搜索词或筛选变化时窗口重置为 120；`onClipboardChanged` 推送或 `refreshHistory()` 刷新时保留当前窗口（数据变少时按实际条数渲染）。
- 全选保持原语义：作用于当前搜索/筛选后的全部条目（包括尚未渲染的记录），不因渲染窗口漏选；批量栏新增“作用于当前筛选结果的全部 N 条，包括未显示的记录”，同时保留已选计数、indeterminate 和跨窗口选择。`selectedIdSet` 用 `Set` 做成员判断，并修复取消全选时的 O(N²) `includes` 过滤；10,000 条全选测量显著低于优化前（见 §4.3）。
- 条目继续支持点击复制、Enter；补充 Space 激活（`.self`，避免子操作按钮冒泡）。原有复制/预览/置顶/删除/片段/发送/清空/暂停逻辑不变；`initSnippets → clipboardHistory` 加载顺序、`onClipboardChanged` 订阅、30 秒 timer、`onUnmounted`/`dispose` 清理未变。

## 4. 隔离基线与复测

### 4.1 环境与方法

- 参考环境（脚本 `environment` 字段）：2026-12-22，Linux x64，Intel Core i9-9900K（16 逻辑核），30,738MB 内存，Node v24.24.0，Electron 41.2.0，NToolBox 1.4.1，`DISPLAY=:0`。这是本机一次参考测量，不是 CI 性能门禁或生产承诺。
- 每次运行使用独立 Electron 进程和临时 `XDG_CONFIG_HOME`/`XDG_DATA_HOME`/`XDG_CACHE_HOME`/`XDG_STATE_HOME`；历史以旧版 `clipboard-history.json` 写入、`paused: true`、`clipboard_history.max_entries=N`，首次启动导入 SQLite。未执行真实复制，未读写真实用户 profile 或系统剪贴板。
- 复测命令使用 `npm run bench:lists -- --skip-files --clipboard-entries=<N> --force-timer-shim --out=<临时 JSON>`。本机原生 `requestAnimationFrame` 在部分路由过渡中会停止触发（首轮 1,000/10,000 运行出现过渡停滞的超时），因此所有报告数据均使用脚本的 `--force-timer-shim`（仅在测量进程内用 16ms 定时器替代 rAF）；挂载时间因此包含约 16ms 级的过渡调度开销，不是 GPU 首帧或绘制耗时。
- **就绪口径已变化**：LIST-01 的 300 条基线等待“所有 300 项进入 DOM”；本轮等待“120 条初始窗口渲染完成”。因此本次挂载时间与旧报告不能作为同一测量条件下的严格 A/B；可比较的是 DOM 数量、历史 IPC/响应大小和堆量级。
- 历史 IPC 每次取 10 个样本；`bytes` 为首次响应 JSON 序列化 UTF-8 大小；挂载为 1 次首次 + 4 次预热样本，表中 p95 等于 4 个预热样本的最大值；搜索用均匀分布在全历史中的 10 个唯一标记，每次等待仅命中 1 项；全选从点击“选择”计时到 `已选 N 项` 和范围提示出现；随后点击一次“显示更多”，验证 240 条节点已渲染并保持选中。DOM 为 `document.querySelectorAll('*').length`；堆为 GC 后 CDP `Runtime.getHeapUsage` 的 renderer JS 堆，不含 DOM/native/GPU 内存。

### 4.2 测量结果

| 历史条数 | 历史 IPC p50 / p95 | 响应 bytes | 首次挂载 | 预热挂载 p50 / p95（n=4） | 搜索 p50 / p95 | 全选耗时 |
| -------: | -----------------: | ---------: | -------: | -------------------------: | -------------: | -------: |
|      300 |       2.3ms / 5.8ms |     55,827 |  181.5ms |          119.7ms / 120.9ms |    9.7ms / 15.3ms |    33.0ms |
|    1,000 |       4.1ms / 5.4ms |    186,027 |  183.1ms |          121.4ms / 153.2ms |   10.3ms / 16.4ms |    35.8ms |
|   10,000 |      36.2ms / 47.9ms |  1,860,027 |  248.2ms |          182.7ms / 207.7ms |   22.5ms / 29.6ms |    79.7ms |

| 历史条数 | 初始渲染 / DOM 中 `.clipboard-item` | DOM 总节点 | GC 后 JS 堆（前 → 后） | 显示更多（120→） | 已选条数 / 选中节点（显示更多后） |
| -------: | -----------------------------------: | ---------: | ---------------------: | --------------: | ---------------------------------: |
|      300 |                             120 / 120 |      4,275 |          4.2MB → 7.2MB |  240 条，82.3ms |                        300 / 240 |
|    1,000 |                             120 / 120 |      4,275 |          4.2MB → 7.6MB |  240 条，84.9ms |                       1,000 / 240 |
|   10,000 |                             120 / 120 |      4,274 |         4.2MB → 20.4MB |  240 条，72.0ms |                      10,000 / 240 |

补充观察：

- 全选 10,000 条、仅挂载 120 个节点时，已选计数为 10,000，批量栏范围为“作用于当前筛选结果的全部 10,000 条，包括未显示的记录”；全选耗时从优化前探索运行的约 320.9ms 降到 79.7ms（同环境单次对照，受启停与 GC 波动影响）。
- 1,000 条时搜索“未渲染区域”的旧条目标记（例如 `clipboard-baseline-0950`）能命中 1 条；清空搜索恢复 120 条窗口和“剩余 880 条”。
- 10,000 条首次挂载 248.2ms、预热 p95 207.7ms，已经接近或略超 LIST-01 曾用的 200ms 暂定交互口径（该口径原本就不是跨数据规模承诺，且本轮使用 timer shim 并包含路由过渡）。搜索 p95 29.6ms、全选 10,000 条 79.7ms 低于该口径。
- 10,000 条时响应从 55,827 bytes 增至 1,860,027 bytes，GC 后堆从 7.2MB 增至 20.4MB；DOM 总节点保持在约 4,275。剩余扩展成本主要来自主进程全量历史 IPC 与 renderer 中的完整数组，而非挂载的卡片节点。

### 4.3 与 LIST-01 的对照边界

- LIST-01 的 300 条旧实现（当时就绪口径为 300 项全部进入 DOM）记录的 DOM 总节点为 9,854；本轮同为 300 条、但只渲染 120 条窗口，DOM 总节点为 4,275。该项差异来自窗口策略，不是测量噪音。
- 本轮 300 条复测中历史 IPC、搜索、全选等数值与 LIST-01 量级相近（历史 IPC p95 5.8ms 对旧 7.9ms；搜索 p95 15.3ms 对旧 9.8ms；全选 33.0ms 对旧 30.2ms），但样本量、就绪口径、rAF 模式与堆均存在差异，不宣称逐项更快。
- 本轮的有价值结论是 **DOM 节点不再随总历史线性增长**：300、1,000、10,000 条均为 120 个列表项、约 4,275 个总节点；而历史 IPC 响应、渲染器数组/堆仍线性增长，后续需要分页/增量读取才能让超大历史保持较低内存和首屏时延。

## 5. 验证

### 5.1 自动化

- 新增 3 个 spec 文件、净增 28 个用例；全量 `npm test`：**340 文件 / 2307 用例通过**（此前 337 文件 / 2279 用例）。
  - 共享/主进程：`clipboardSettings.spec.ts`、`configValidation.spec.ts` 覆盖 49/0/负数/小数/非安全数/字符串等非法值与最小 50、>300 合法值；`clipboardRepository.spec.ts`、`clipboardHistory.spec.ts` 覆盖 1,000 条加载、默认 300 分页、offset、裁剪与置顶保留。
  - 设置：新增 `preferencesState.spec.ts` 6 例与 `GeneralPanel.spec.ts` 1 例，覆盖预设提示、合法/非法草稿、失焦恢复、外部刷新/合并同步、自由数字输入与最小/无 max 属性；扩展配置校验与外部配置集成测试。
  - Clipboard 页面：`useClipboardHistory.spec.ts` 2→11 例，新增 `index.spec.ts` 4 例；覆盖 120 条初始窗口、300/1,000/10,000 条输入、显示更多与剩余数、搜索/筛选重置、刷新保留窗口、全选范围（包括隐藏项）、全选后显示更多保留选中、批量操作、点击/Enter/Space、生命周期清理。
- 定向 vitest 验证 34 文件 / 276 用例通过；`npm run typecheck`、`npm run format:check`、`npm run lint:check`、`npm run check:structure`、`npm run check:docs` 通过（测试计数已同步到 README/AGENTS/测试文档）。
- 最终正常 `npx electron-vite build` 与 `npm run test:e2e`（路由 + 设置/模块/插件/业务流隔离冒烟）通过，正常构建产物不含 `out/renderer/.vite/manifest.json`。
- 未新增依赖、IPC 契约或数据库迁移。

### 5.2 隔离真实 UI 验证

使用隔离 XDG profile、独立远程调试端口和真实构建产物（未改源码）验证 4 个组合：zh-CN/light/1360×900、en-US/dark/760×900、zh-CN/dark/760×900、en-US/light/1360×900；共 338 项断言通过、0 失败、20 张截图，无未捕获 JS 异常或 `console.error`。

- 设置 → 通用：初始 `max_entries=1000` 显示 1000；`type=number`、`min=50`、`step=1`、无 `max`；输入 5000 并失焦后 `config.json` 持久化 5000。非法值空串、20、12.5 失焦后均恢复显示 5000 且配置保持 5000；关闭持久化开关时输入禁用，再开启恢复可用。
- Clipboard 页（隔离 1,000 条、paused）：初始 120 条，“显示更多（剩余 880 条）”可见；搜索未渲染旧条目 `clipboard-baseline-0950` 命中 1 条，清空后恢复 120 条与剩余 880。选择模式范围提示、1,000 已选计数、显示更多后 240 条且选中保留均通过；窄窗无水平溢出，明暗主题与中英文文案正常。
- 键盘：在隔离实例中用 CDP 发送 Enter/Space，选择模式下同一条目激活处理器切换选中，证明键盘接线正常；未执行真实复制，避免写入系统剪贴板。设置输入焦点测试在强制窗口聚焦（`Page.bringToFront` + 焦点模拟）并确认 `activeElement === input` 后通过；未聚焦的早期轮次不作为产品结论。
- 验证结束后按进程组终止 Electron，删除临时脚本、profile、日志和截图；未改业务源码或测试，既有 `.tmp-mcp-test` 未触碰。

## 6. 限制与后续

1. **没有服务端分页/搜索**：`clipboardHistory` 和 clipboard 变更事件仍序列化/推送完整 `entries`；10,000 条时响应 1.86MB，JS 堆约 20.4MB。大于 10,000 条、图片缩略图较多或单条文本很大的历史未测，不能按“无上限”推断性能。
2. **批量操作仍逐条 IPC**：全选 10,000 项后批量置顶/删除会按 id 依次调用 10,000 次主进程；本次只验证选中集合和提示，未优化、未性能测试批量写路径。取消全选已从 O(N²) 改为 Set，但逐条 IPC 仍是主要剩余成本。
3. **窗口不是虚拟滚动**：DOM 节点在用户显式追加时增长；未做自动触底加载、DOM 回收或滚动锚点。长历史要回看旧项需点多次“显示更多”；搜索/筛选仍重置窗口。
4. **全选范围有意保留为当前筛选结果全集**：包含未渲染项，批量栏已明确展示；用户可能对未看见的项执行置顶/删除，现有确认流程和计数不变。若产品希望“仅选已显示条目”，应另行定义，不在本次擅自更改。
5. **无“完全不限条数”选项**：保留条数最小 50、默认 120，用户可选择任意更大的安全整数；未取消按条数保留、按天 retention 或图片容量限制。输入极大的安全整数会尝试加载/保留同样多历史，本次未提供额外技术保护上限。
6. **基线与验证环境限制**：测量是本机 Linux X11 隔离单次运行，无 CI 门禁、跨平台、真实磁盘或真实剪贴板内容；使用合成文本和 timer shim；初始挂载在 10,000 条时已接近/略超 200ms，若产品要把 10,000 条以上或 200ms 作为承诺，应增加主进程分页/增量读取、扩展规模测量并重新确认目标。

## 7. 复现

```bash
# 构建当前代码
npx electron-vite build

# Clipboard 基线：显式历史规模，强制基线专用 rAF 定时器 shim（只影响测量进程）
npm run bench:lists -- --skip-files --clipboard-entries=300 --force-timer-shim --out=/tmp/ntb-clipboard-300.json
npm run bench:lists -- --skip-files --clipboard-entries=1000 --force-timer-shim --out=/tmp/ntb-clipboard-1000.json
npm run bench:lists -- --skip-files --clipboard-entries=10000 --force-timer-shim --out=/tmp/ntb-clipboard-10000.json

# 全量验证
npm run format:check
npm run lint:check
npm run typecheck
npm run check:structure
npm test
npm run check:docs
npm run test:e2e
```

- 脚本支持 `--clipboard-entries=<正整数>`（默认 1000）、`--skip-files`、`--out=<path>`；`--force-timer-shim` 为本次测时环境新增，若不使用，脚本仍会在启动探测到原生 rAF 不可用时自动安装 shim。
- 基线与测试只使用隔离 XDG、临时数据库和合成历史；不触碰 `5173`、用户数据库容器、真实 profile 或系统剪贴板。

---

本报告记录 LIST-02 在取消 300 条上限后的实现、复测与残留；共 3 个新 spec 文件及既有 spec 的扩展，完整全量结果见 [执行任务清单](../engineering-execution-plan.md) 与 [工程演进路线图](../engineering-evolution.md)。
