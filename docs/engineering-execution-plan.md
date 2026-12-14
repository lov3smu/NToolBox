# NToolBox 工程演进执行任务清单

> 版本：执行草案 v0.19　｜　日期：2026-12-22　｜　状态：已批准；表中全部任务已完成（含按产品指示取消 300 上限并重新实施的 LIST-02）。DEP-01/02/03、LIST-01/03 与 IPC-01/02 已实现，SET-01 已审结、SET-02 已实现（保存行为不变）、SET-03 已实现（服务商/模型写协议统一，行为修正经确认）、SET-04 已实现（同步/导入导出/托管配置等待修复）、SET-05 已实现（configChanged 外部变更合并，行为修正经确认）、SET-06 已实现（设置收尾、macOS 关闭握手与合并细化）、SET-07 已实现（设置退出握手、差量并发保护与数组合并）、SET-08 已实现（设置显式写入基线与主进程数组竞态保护）、IPC-PERF-01 已建立 IPC 负载/频率基线、IPC-PERF-02 已优化 Top 1–2 并复测、BUNDLE-01 已建立 chunk/路由懒加载基线、START-01 已建立 20 次冷启动与依赖 DAG 基线、MOTION-01 与 LIFE-01 已完成审计、BUNDLE-02/03 已实现（重依赖按需加载）、MOTION-02 已实现（动效/减少动效整改）、START-02 已实现（冷启动优化并确认目标值）、LIFE-02 已实现（生命周期缺口修复与压力测试）、DX-01 已实现（ToolModule 专用脚手架）、MCP-01 已完成审计、MCP-02 已实现（MCP 风险/执行层审批与 eval）、LIFE-03 已实现（长会话首批分页与全历史可达性）、LIST-02 已按产品指示取消 300 上限重新打开并实现；各项未关闭的残余风险记录在对应报告　｜　依据：[工程演进路线图](./engineering-evolution.md)

## 1. 使用说明

这是产品负责人提供的技术改进项的可执行拆分。任务状态统一为：`待评审 → Ready → In Progress → In Review → Done / Blocked / Closed（经评审不实施）`。除总览中标为 Done/Closed 的任务外，其余工程项尚未实施。

优先级前缀使用 `E-P0/E-P1/E-P2`，表示工程风险，不等同于产品发现阶段 P0。点估算为**暂定工程人日**（不含跨平台人工验收、产品评审和返工，误差约 ±50%）；每个任务开始前必须核实范围和 code owner。

## 2. 执行总览

| ID          | 优先级 | 任务                                   | 前置依赖       |   估算 | 建议角色          | 当前状态 |
| ----------- | ------ | -------------------------------------- | -------------- | -----: | ----------------- | -------- |
| DEP-01      | E-P0   | 生产/开发依赖边界盘点                  | 无             |   1–2d | Build/Release     | Done     |
| DEP-02      | E-P0   | 修复确认的依赖分类并加 CI 守卫         | DEP-01         |   1–3d | Build/Release     | Done     |
| DEP-03      | E-P0   | 干净 staging 安装/启动冒烟             | DEP-01、DEP-02 |   1–2d | QA/Release        | Done     |
| LIST-01     | E-P0   | Clipboard/FileExplorer 大列表基线      | 无             |   1–2d | Renderer/QA       | Done     |
| LIST-02     | E-P0   | Clipboard 长列表优化（取消 300 上限） | LIST-01        |   2–5d | Renderer/Main     | Done     |
| LIST-03     | E-P0   | FileExplorer 大目录虚拟化/分页         | LIST-01        |   3–6d | Renderer/Main     | Done     |
| IPC-01      | E-P1   | IPC 域归属与生成链路图                 | 无             |   1–2d | Architecture      | Done     |
| IPC-02      | E-P1   | 按域拆分 IPC 子契约、保留聚合出口      | IPC-01         |   3–6d | Main/Preload      | Done     |
| SET-01      | E-P1   | settingsState 剩余耦合与保存时序图     | 无             |     1d | Renderer/Settings | Done     |
| SET-02      | E-P1   | 拆分 settings 根编排器的首个高收益域   | SET-01         |   2–4d | Renderer/Settings | Done     |
| SET-03      | E-P1   | 服务商/模型持久化写协议统一            | SET-02         |   2–4d | Renderer/Settings | Done     |
| SET-04      | E-P1   | 同步/导入导出/托管配置等待修复         | SET-02         |   1–2d | Renderer/Settings | Done     |
| SET-05      | E-P1   | 设置窗口外部配置变更合并               | SET-02         |   3–5d | Renderer/Settings | Done     |
| SET-06      | E-P1   | 设置剩余收尾与合并细化                 | SET-05         |   3–5d | Renderer/Main     | Done     |
| SET-07      | E-P1   | 设置保存剩余边界：退出握手、差量并发与数组合并 | SET-06         |   3–5d | Renderer/Main     | Done     |
| SET-08      | E-P1   | 设置显式写入基线与主进程数组竞态保护   | SET-07         |   2–4d | Renderer/Main     | Done     |
| IPC-PERF-01 | E-P1   | IPC 负载/频率基线                      | 无             |   1–2d | Main/Renderer     | Done     |
| IPC-PERF-02 | E-P1   | 优化 Top 1–2 IPC 热点                  | IPC-PERF-01    |   3–7d | Main/Renderer     | Done     |
| BUNDLE-01   | E-P1   | Renderer chunk 与路由加载基线          | 无             |   1–2d | Renderer/Build    | Done     |
| BUNDLE-02   | E-P1   | Markdown/MathJax/Highlight 按需加载    | BUNDLE-01      |   2–4d | Renderer          | Done     |
| BUNDLE-03   | E-P1   | 确认 Office 导出 Skill 已按需加载      | BUNDLE-01      | 0.5–1d | Main/Build        | Done     |
| MOTION-01   | E-P1   | 动效时长与 reduced-motion 审计         | 无             |   1–2d | UI/Renderer       | Done     |
| MOTION-02   | E-P1   | 整改超时动效与 layout 动画             | MOTION-01      |   2–4d | Renderer          | Done     |
| START-01    | E-P2   | 冷启动基线与初始化依赖 DAG             | 无             |   2–3d | Main/QA           | Done     |
| START-02    | E-P2   | 并行化可独立初始化、移除无依据硬等待   | START-01       |   2–5d | Main              | Done     |
| DX-01       | E-P2   | ToolModule 专用脚手架                  | IPC-01         |   3–5d | DX/Architecture   | Done     |
| MCP-01      | E-P2   | MCP 写/破坏操作风险矩阵与现有覆盖审计  | 无             |   1–2d | AI/Security       | Done     |
| MCP-02      | E-P2   | 增加 MCP 权限 eval / 回归用例          | MCP-01         |   2–4d | AI/Security       | Done     |
| LIFE-01     | E-P2   | Listener/Timer 订阅生命周期盘点        | 无             |   2–4d | Renderer          | Done     |
| LIFE-02     | E-P2   | 修复确认的生命周期缺口并加压力测试     | LIFE-01        |   2–5d | Renderer/QA       | Done     |
| LIFE-03     | E-P2   | 长 Chat 会话内存/分页验证              | 无             |   2–4d | Chat/SQLite       | Done     |

## 3. 任务卡

### E-P0：发布正确性与大列表可用性

#### DEP-01/02 当前实现记录

- `scripts/runtimeDependencyPolicy.ts` 现在是 Main/Preload 的 external runtime 清单唯一来源，`electron.vite.config.ts` 从该清单构建 Rollup external 配置。
- 新增 `tests/runtimeDependencies.spec.ts`：校验 external npm package 位于 `dependencies`、Electron 作为 Electron runtime 提供包例外，以及复制到 `out/skills` 的 builtin Skill handler bare imports 有 production dependency。
- 当前静态审计未发现 external/runtime Skill import 缺少 production package，因此没有移动 `package.json` 依赖；Electron 本体保持在 `devDependencies`。
- staging 打包启动验收仍由 DEP-03 完成，不能以本测试替代。

#### DEP-03 当前实现记录

- 新增 `scripts/staging-smoke.ts`：在临时目录复制 `package.json`、`package-lock.json`、`.npmrc`、`out/` 与 `resources/`，以 `npm ci --omit=dev` 仅安装生产依赖，校验生产依赖完整且未包含 Electron/Vite/Vitest 等开发依赖，再以隔离 XDG 目录启动 Electron 构建产物。
- 冒烟检查应用挂载、preload 桥接、配置读取、首页、设置 → 存储页、插件开发说明页，并扫描主进程日志捕获 `MODULE_NOT_FOUND`、原生模块 ABI 装载失败等错误。
- 本地 2026-12-17 运行 `npm run test:staging` 通过：临时 staging 安装 277 个包，配置读取、关键页面与启动检查全部通过；生产依赖安装使用临时 node-gyp 目录和 Node 头文件，避免写用户主目录缓存。
- 已添加 npm 脚本 `test:staging`，并接入 `.github/workflows/build.yml` Linux verify job（`xvfb-run -a npm run test:staging`）。此次会话未实际触发远端 CI 运行，需在推送后确认流水线结果。

#### LIST-01 当前实现记录

- 新增 `scripts/list-baseline.ts` 与 npm 脚本 `bench:lists`，在隔离临时 XDG/数据库中使用构建产物，测量 Clipboard 与 FileExplorer 1k/10k/50k 列表；支持 `--sizes`、`--skip-files`、`--out`。
- 本地 2026-12-17 完成基线。Clipboard 300 条上限内读取/挂载/搜索均在暂定目标内；FileExplorer 10k/50k 预热挂载 p95 分别约 1.77s/8.21s、DOM 90,558/450,558 节点，主要瓶颈为 renderer DOM 与堆内存。完整数据、环境限制与未测项见 [基线报告](./engineering-baselines/list-baseline.md)。
- 决策：关闭 LIST-02（不实施）；LIST-03 以虚拟滚动/窗口化列表为首选。主进程目录读取在 50k 时仍有约 1.36s p50 与 9.74MB payload，作为虚拟滚动后的独立复测/后续任务，不与首轮实施混做。
- 2026-12-22 产品指示取消 Clipboard 300 条上限，LIST-02 重新打开并实施；上述 300 条关闭结论保留为历史依据，新实现见下方 LIST-02 记录与 [LIST-02 报告](./engineering-baselines/clipboard-long-list.md)。
- 未修改列表产品实现；本轮交付可复现基线、报告和任务决策。默认 120 条未单独复测，以 300 条上限为最坏情况。

#### LIST-03 当前实现记录

- 新增 `useExplorerVirtual.ts`：普通目录浏览超过 200 项时，FileExplorer list/grid 只渲染可视窗口和 overscan；搜索模式仍全量渲染（主进程结果上限 500 条，行高可变）。
- FileExplorer page 变体改由 `.fx-scroll` 内部滚动；虚拟 grid 使用固定两行名称高度并省略超出部分，非虚拟路径保持自然高度。条目模板和点击/右键/拖拽/键盘处理器沿用原实现。
- 本地 2026-12-18 复测：列表预热挂载 p95（1k/10k/50k）从 412.5/1,773.6/8,212.6ms 降至 114.1/367.5/1,537.4ms；DOM 节点从 9,558/90,558/450,558 降至 884/884/883；GC 后堆从 11.0/251.6/749.1MB 降至 5.9/10.8/78.2MB。50k 主进程 `readDirectory` 仍有 p50 1.39s、约 9.72MB 响应，是剩余主导延迟；主进程读取优化作为独立后续评审。完整数据与限制见 [LIST-03 报告](./engineering-baselines/file-explorer-virtualization.md)。
- 隔离 UI 验证覆盖 light/1360×900、dark/760×900 下的 1k 列表与网格以及 10 项目录非虚拟路径；测试覆盖虚拟范围、滚动窗口更新、grid、搜索结果全量路径与条目事件处理器。
- 未新增依赖；不实施后端分页/目录分批读取。50k 在本机无帧测时环境的自动 scroll 事件未在 5s 内到达，手动 scroll 事件正常更新窗口，建议在正常渲染帧环境再复核。

#### LIST-02 重新打开当前实现记录（2026-12-22）

- 产品指示取消 Clipboard 300 条上限，重新打开原 Closed 的 LIST-02；LIST-01 的 300 条结论只保留为当时上限的历史依据。
- 配置：保留条数默认 120、最小 50，取消固定档位与 300 上限，任意安全整数可配置；`shared/clipboardSettings.ts` 统一校验/归一化，`configValidation` 同步。设置页改为 `type=number`、`min=50`、无 `max` 的自由输入，提示常用值与“可输入任意整数”；非法/清空草稿不保存、失焦恢复已保存值，外部配置刷新/合并同步；返回 key/顺序未变。
- 主进程：`listClipboardEntries` 省略 limit 时默认页大小仍为 300，显式 limit 不再被 300 截断；旧 JSON 导入、`loadClipboardEntries`、`trimHistory`、`pruneClipboardEntries` 和图片容量语义不变，1,000/10,000 条历史验证可完整加载。未改 IPC 契约、SQLite schema、retention 日期或新增依赖。
- Renderer：`CLIPBOARD_RENDER_BATCH=120`，初始只挂载 120 条，列表底部“显示更多（剩余 N 条）”每次追加 120 条；搜索/筛选/计数覆盖完整历史，搜索词或筛选变化重置窗口，状态刷新保留当前窗口。全选仍作用于当前筛选结果全部条目（含未渲染项），批量栏显式提示范围；选中集合用 `Set` 消除 O(N²) 的 `includes` 成员判断，选中项跨窗口保留。补充 Space 激活，原有生命周期清理顺序未改。
- 隔离基线（300/1,000/10,000 条，旧 JSON 导入、`--force-timer-shim`）：初始与预热 DOM 始终 120 项、约 4,275 个总节点；10,000 条时历史 IPC p95 47.9ms（1.86MB）、首次挂载 248.2ms、预热挂载 p95 207.7ms、搜索 p95 29.6ms、全选 10,000 条 79.7ms、GC 后堆 20.4MB。完整数据、方法与限制见 [LIST-02 报告](./engineering-baselines/clipboard-long-list.md)。
- 验证：新增 3 个 spec 文件、净增 28 例；全量 **340 文件 / 2307 用例**通过（旧 337/2279）；定向 34 文件/276 例通过；`format:check`、`lint:check`、`typecheck`、`check:structure`、`check:docs` 与隔离真实 UI 四组合（中英/明暗/宽窄，338 项断言、20 张截图）通过，无 JS/console 错误；最终正常构建与 `npm run test:e2e` 通过，构建产物不含 `out/renderer/.vite/manifest.json`。
- 残留：主进程 `clipboardHistory` 与变更事件仍返回全量 entries，renderer JS 堆随总条数增长；批量置顶/删除仍逐 id IPC；窗口为手动追加而非虚拟滚动/自动加载；未做服务端分页/搜索，未测 >10,000 条、图片型历史与真实用户数据；保留条数仍可配置（最小 50，无“完全不限条数”选项）。

#### DEP-01：生产/开发依赖边界盘点

**范围**

- 盘点 `main/preload/skills` 的 bare imports，与 `electron.vite.config.ts` 的 `external` 对照。
- 将包逐一标记为：Electron 提供、生产运行 external、构建期内联、纯开发/测试。
- 检查 renderer imports 是否已进入 Vite bundle；不能仅因源码 import 就认为必须安装到用户环境。
- 记录 package 名、导入方、打包方式、当前依赖组、是否随产物携带、验证方法。

**验收**

- 每个 external 项有唯一分类；Electron 本体作为开发/打包工具的例外有理由记录。
- 每个主进程/技能运行时依赖有生产包来源；bundle 内联模块不会被误判为 external 缺项。
- 给出确认的错分清单；如无错分，记录“审计通过”，不为满足任务标题而移动依赖。

#### DEP-02：修复依赖分类并建立守卫

**依赖**：DEP-01 发现一个或多个确定错误项后执行；否则只做守卫。

**验收**

- 修正后 lockfile 同步。
- 静态守卫比较 external npm modules 与 `dependencies` 白名单；允许的 Electron/runtime 例外显式声明。
- 构建和类型检查通过；无新增依赖。

#### DEP-03：干净 staging 安装/启动冒烟

**验收**

- 使用 lockfile 在隔离 staging 中安装/准备生产运行依赖，并验证已构建产物能启动、读取配置、打开关键页面。
- 捕获 `MODULE_NOT_FOUND`、原生模块装载失败和资源路径问题。
- 至少在 CI 主平台验证；跨平台打包按发行矩阵抽测。

#### LIST-01：Clipboard / FileExplorer 基线

**数据集**：Clipboard 按当时配置上限（`CLIPBOARD_HISTORY_LIMITS` 最大 300 条）合成（默认值 120 是更小子集，本轮以 300 条上限为准）；FileExplorer 合成 1k、10k、50k 个目录项。文件内容不需要真实敏感数据。（LIST-01 当时上限为 300；该上限已于 2026-12-22 取消，后续复测见 LIST-02 报告。）

**测量**：首次可见内容、筛选、排序、滚动、选择/复制、主进程读取时间、renderer DOM 数、内存变化；固定参考硬件/版本。

**验收**

- 产出 p50/p95 和瓶颈归因（主进程文件枚举、IPC 传输、renderer 排序或 DOM）。
- Clipboard 在允许上限内达到交互目标时，记录证据并将 LIST-02 关闭为“无需虚拟化/分页”，不制造超出产品配置的 1k/10k 工作负载；只有证实存在用户可触发的问题才实施优化。
- 比较 FileExplorer virtual list 与目录分页的交互代价。
- 出具选择结论后，LIST-02/03 才按一种主要策略实施，避免同时叠加虚拟化、分页和复杂缓存。

#### LIST-02：Clipboard 长列表

**范围**：2026-12-22 产品取消 300 条上限后重新打开：保留可配置保留条数（默认 120、最小 50、不设产品上限）下的搜索、类型筛选、置顶、多选、复制、图片预览、自动采集和 retention 语义。

**验收**

- 设置/校验接受任意 ≥50 的安全整数并拒绝非法值；主进程加载、旧 JSON 导入与裁剪不再被 300 上限截断。
- 长历史初始只渲染分段窗口（120 条），可显式显示更多；DOM 节点数不随总历史条目线性增加、首屏优先呈现。
- 全选仅作用于已定义范围（当前视口/过滤结果/已加载数据必须明确），不会静默丢选中项。
- 页面挂载/卸载时 clipboard listener/timer 清理行为不回归。
- 搜索、键盘操作和点击行为通过组件/集成测试。

#### LIST-03：FileExplorer 大目录

**LIST-01 决策**：以虚拟滚动/窗口化列表为首选；保留 list/grid、排序、搜索、选择、右键、拖拽等语义。主进程分页/增量读取作为虚拟滚动后的独立评估。

**范围**：保持 list/grid、排序、搜索截断提示、右键菜单、拖拽、路径边界和异步目录大小计算。

**验收**

- 大目录不一次把全部可视节点挂载到 DOM；若采用后端分页/目录分批读取，目录/文件排序和“搜索当前目录/递归搜索”语义明确。
- 搜索上限及 `searchTruncated` 继续准确；取消/切换目录后迟到结果不覆盖新目录。
- 使用工作区沙箱和合成文件，不触及用户目录。

### E-P1：维护性、通信与交互体验

#### IPC-01 当前实现记录

- 新增 [IPC 域归属与生成链路图](./architecture/ipc-domain-map.md) 与 [完整通道总表](./architecture/ipc-channel-map.md)：352 个方法通道全部唯一映射到 34 个 `register...Handlers` 函数；其中 13 个 host 常驻 owner 共 133 个通道，20 个工具模块 owner 通过 21 个注册函数覆盖 219 个通道。35 个工具模块中 20 个实现 `registerIpc`，其余 15 个没有模块自有 IPC。
- 现状确认无独立 build-time IPC codegen：preload 与 renderer 门面都由运行时遍历 `IPC_METHODS` / `IPC_LISTENERS` 生成。`shared/ipc.ts` 的四个聚合出口都必须保留；renderer 另有一个 370 项显式解构导出清单，当前完整但尚无测试守卫，已作为 IPC-02 的首要补测项。
- 事件侧 18 个 event channel / 18 个 listener 全部有主进程发送点与 renderer 导出；`navigateTo` 为多生产者跨域事件，不能按单模块归属处理。完整 channel→handler→preload→renderer→owner 映射及 `shared/ipc.ts` 消费/聚合出口说明见报告第 4–6 节。
- 现有 `tests/ipcContract.spec.ts` 与 `tests/ipcRegistration.spec.ts` 通过（2 文件、13 用例）。本次只新增/更新文档，未改动 `src/` 契约、handler、preload 或 renderer；同时修正 `.agents/rules/ipc-tools.md` 中旧式 `registerToolModuleIpc` 名称并链接本报告。
- IPC-02 建议：保持四个聚合出口和成员不变，按 owner 域拆分子文件并由 barrel 单向聚合；先补聚合等价、renderer 显式导出、preload key 集合与域依赖守卫，再迁移低耦合小域，`host/app` 与 `host/extensions` 的进一步子域拆分留待后续评审。详见报告第 8 节。

#### IPC-02 当前实现记录

- 契约定义按 owner 域拆分至 `src/shared/ipc/host/`（13 个 host owner）与 `src/shared/ipc/module/`（20 个工具模块 owner）；跨域 `navigateTo` 事件在 `common.ts`。`core.ts` 提供 `IpcDomainContract` 等共享片段类型与聚合器，`compatOrder.ts` 保持四个聚合出口的旧顺序，`domains.ts` 为唯一注册表，`src/shared/ipc.ts` 只保留 `IPC_CHANNELS` / `IPC_METHODS` / `IPC_EVENTS` / `IPC_LISTENERS` 四个兼容导出。
- 兼容性：迁移时对照 IPC-01 契约快照核对 352 个方法通道的方法名、channel、fallback 与聚合顺序，以及 18 个事件/监听器的键、channel 与顺序，均未变化；main handler 注册、preload 循环、renderer 显式导出、handler 返回 envelope 均未改动。未新增 IPC payload 类型；新增共享片段类型仅在 `src/shared/ipc/core.ts` 定义，main/renderer 无重复定义。
- 域契约文件只依赖 `src/shared/ipc/core.ts`，不互相导入或反向导入 barrel；聚合器从域片段取值并按 `compatOrder.ts` 重建公开导出，测试校验域注册表覆盖、域聚合、顺序与冻结。
- 守卫：`tests/ipcContract.spec.ts` 增加域聚合、顺序、冻结、域依赖与注册表测试；新增 `tests/ipcBridge.spec.ts` 覆盖 preload 暴露键、逐方法 channel 调用、逐监听器订阅/退订与 renderer 显式导出清单；`tests/ipcRegistration.spec.ts` 保持通过。IPC 守卫 3 个文件、22 个用例通过。
- 验证：全量 `npm test`、`npm run typecheck`、`npm run lint:check`、`npm run format:check`、`npm run check:structure`、`npm run check:docs` 与 `npx electron-vite build` 通过。

#### IPC-01 / IPC-02：按域拆 IPC 子契约

**IPC-01 产物**：channel→handler→preload→renderer→owner 域映射；说明 `shared/ipc.ts` 哪些内容由生成器消费、哪些必须继续作为聚合出口。

**IPC-02 验收**

- 只移动契约定义，不改变现有 channel 字符串、方法名、返回结构或运行行为。
- 通过 `ipcContract`、`ipcRegistration`、preload 生成/一致性测试。
- 共享类型不能在 main/renderer 重复定义；无工具域之间的循环依赖。
- `shared/ipc.ts` 可保留兼容 barrel，但域内新契约落在明确子文件。

#### SET-01 / SET-02 / SET-03：设置状态根工厂与持久化写协议

**迁移前基线**：根状态工厂已使用多个 `create*State` 域工厂；该任务针对 SET-01 审结时的 944 行根编排和仍偏大的子域，不重复抽取已拆域。

**SET-01 产物**：变量/函数/生命周期依赖图，尤其自动保存 flush、路由 query 深链、服务商卡片显式保存、托管配置和 `configChanged`。

**SET-02 验收**

- 每次只拆一个高内聚边界，不改变 `createSettingsState()` 公共返回 key/行为。
- 保留设置 tab 切换/关闭/卸载前自动保存冲刷及校验顺序。
- 相关 settings composable/spec、deep-link、autosave 测试通过；不新增公共 UI 组件或依赖。

**SET-03 验收**

- 服务商卡片保存/移除、聊天默认模型选择与 model kind 自动保存共用同一序列化写协议；显式写入前先冲刷当前挂起的自动保存。
- 聊天模型选择不再因部分写入刷新 model kind 快照，未落盘字段可被后续冲刷保存。
- 保留卡片显式保存/还原/移除的交互与失败反馈；卡片字段不进入自动保存签名；主进程 `saveChain` 合并语义不变。
- `createSettingsState()` 330 个返回 key/顺序不变；不新增公共 UI 组件或依赖。

#### SET-04：同步、托管配置与配置导入导出等待一致性

**SET-04 验收**

- 同步预览/确认、托管配置应用/清除/立即同步、配置导入/导出具备保存时序守卫；显式写入前等待当前挂起的自动保存。
- `refreshManagedProfile` 与 `exportSettingsConfig` 不再绕过自动保存；业务 busy 门控、成功/失败 Toast、`reloadConfig` 与整页重载时序不变。
- 保留 `createSettingsState()` 330 个返回 key/顺序、主进程 patch 合并与卡片显式保存语义；不新增公共 UI 组件或依赖。

#### SET-05：设置窗口外部配置变更合并

**SET-05 验收**

- 设置根工厂订阅 `configChanged`，只合并 7 个自动保存 kind；按自动保存 payload 字段/字段组以最近保存基线做三向合并：外部改动刷新本地未编辑字段，本地未保存输入优先，冲突时保留本地值并让下一次自动保存覆盖外部同字段。
- 非自动保存字段（服务商卡片、图床等显式草稿）不自动刷新；根工厂不因合并写回配置、不新开 IPC，不改变 330 个返回 key/顺序及现有 flush/保存/校验/Toast 语义。
- 守卫覆盖纯合并算法、真实根工厂外部事件与基线推进、冲突保留与刷新、草稿隔离、未完整 section 跳过、监听器卸载清理。

#### SET-06：设置剩余收尾与合并细化

**SET-06 验收**

- 设置模板 ref（`settingsContentRef`）经根工厂返回并由 `index.vue` setup 解构；`settingsTab` 事件切页后回写规范化 query；`ai.retry` 初始读取兼容公开配置的 `baseDelayMs`。根工厂返回 key 由 330 增至 331（`settingsContentRef` 追加在原序列末尾）。
- macOS 设置窗口原生关闭前由主进程请求渲染层先落盘当前自动保存；渲染层完成 flush 后通过 `windowClose` 关闭；非 macOS、应用退出与已显式冲刷的关闭路径不重复握手，渲染层失联有超时兜底。
- SET-05 合并映射中的复杂对象拆到子字段；自动保存构建 payload 前等待在途外部合并；本地未保存优先、显式草稿隔离与合并不回写保持不变。
- 守卫覆盖模板 ref 绑定、query 回写、retry 读取、关闭握手、对象子字段与并发等待；IPC 契约与返回 key 守卫同步更新；不新增公共 UI 组件或依赖；全量验证通过。

#### SET-07：设置保存剩余边界

**SET-07 验收**

- 应用退出（`app.quit`、菜单/托盘退出、主窗口退出动作等）在有设置窗口时先等待设置窗口完成自动保存冲刷并关闭，再继续退出；重复退出、渲染层失联/超时和清理重入有保护。
- 自动保存写入由主进程基于渲染层上次保存基线计算叶子差量，只合并本地实际改动字段，使并发窗口内外部写入的无关字段不被覆盖；在途保存不会覆盖同时被外部合并推进的基线。
- auto-save 可标识数组按值/名称做元素级三向合并：不同元素的外部/本地改动组合，同元素本地优先，保留本地顺序并追加外部新增；空/重复标识和超限回退本地整数组并记录冲突。
- 守卫覆盖退出协调、差量计算与主进程应用、基线竞态、数组身份合并与超限回退；全部静态检查、全量测试与构建通过。

#### SET-08：设置显式写入基线与主进程数组竞态保护

**SET-08 验收**

- 服务商卡片保存/移除与聊天模型选择这类携带宽度集合映射的显式设置写入，以对应 last-saved 快照为基线，只提交本地实际改动的 provider、keys/base_urls/models、fallback 与 custom providers 字段；刷新后的基线快照与模型/服务商状态保持同步。
- 主进程 `patchConfig(partial, base)` 在写队列执行时基于最新配置计算差量，避免早于队列等待时计算的旧差量；数组字段按共享规则对 base/local/current 做元素级合并，覆盖 renderer 尚未收到的外部数组改动，无法安全标识或超出上限时回退本地整数组。
- 共享数组规则表统一自动保存条目与主进程数组处理（含 `ai.custom_providers`）；provider、模型选择之外的窄字段面板和托管配置/导入导出等全量写保持既有语义，不借本轮扩大迁移范围；不改变 IPC 契约、根工厂返回 key 或 UI 交互。
- 守卫覆盖 provider/模型基线参数与快照、主进程队列竞态、`ai.fallback.models` 与 `ai.custom_providers` 合并及共享规则接线；全部静态检查、测试与构建通过。

#### SET-01 当前审结记录

- 产出 [设置状态根工厂依赖与保存时序图](./architecture/settings-state-coupling.md)：根工厂创建顺序与晚绑定回边、330 个返回 key 的消费面、7 个保存 kind 的 payload/校验/触发时序，以及服务商卡片、托管配置/同步/导入和 `configChanged` 契约。
- 基线：根工厂 944 行、7 个域工厂；域工厂合计返回 368 个 key，根工厂解构 332 个并返回 330 个。`autoSaveState` 有 106 个入参，`loadSettingsConfig` 解构 119 个依赖；视图侧静态扫描到 328 个返回 key 有消费（`index.vue` 加 9 个面板）。
- 保存时序：400ms 防抖、ready 前不写、文本聚焦时定时器到点放弃冲刷、`force` 只控制错误 Toast；切 tab/query/`settingsTab` 以失败静默的 `flush(false)` 后切页且不 await；关闭/返回/导入/同步等多数 await `flush(true)`；卸载为 fire-and-forget。
- 已记录的主要缺口/风险：macOS 原生关闭无等待冲刷、`refreshManagedProfile`/配置导出/卡片保存未统一等待、服务商卡片直接写入与自动保存队列分裂、设置根工厂不监听 `configChanged`、`settingsContentRef` 未接回模板、`settingsTab` 不更新 query。SET-01 不修改这些行为。
- 测试基线：设置目录现有 4 个组件/面板 spec（4 个用例）通过；未发现针对根工厂、`useAutoSaveConfig`、自动保存、深链、卡片显式保存、托管配置或设置 `configChanged` 契约的自动化测试。SET-02 开工前需补特性测试；建议首个边界为“设置生命周期/保存协议编排”，服务商/模型持久化接缝为后续高优先候选。
- 验证：SET-01 未修改运行时源码或测试；设置目录 4 个 spec 通过；本轮复跑 `format:check`、`lint:check`、`typecheck`、`check:structure`、`check:docs`（含全量 297 文件 / 2048 用例）均通过。详见[报告验证与限制](./architecture/settings-state-coupling.md#8-验证与限制)。

#### SET-02 当前实现记录

- 边界：按 [SET-01 报告](./architecture/settings-state-coupling.md)的首刀建议，只抽取设置生命周期/保存协议编排。新增 `src/renderer/src/views/settings/state/lifecycle.ts`，在根工厂创建域状态前提供 `io` 与稳定的 `flush`/`getKind` 端口；`start` 绑定 autoSave 实现、注册 `onMounted`/`onUnmounted`、在挂载时设置平台并组装/调用 `loadSettingsConfig`，卸载时先调用 navigation 的 `dispose()` 再 fire-and-forget 冲刷当前 kind。根工厂不再自己注册生命周期钩子、创建 `autoSaveIo` 或写晚绑定 flush 闭包；sync/navigation/actions 接入稳定端口，autoSave 共享同一个 `io`，`loadSettingsConfig` 的 load→seed→ready 内部顺序仍在 `configLoader`。
- 兼容性：`createSettingsState()` 仍返回 330 个 key 且顺序不变；7 个保存 kind、payload 字段、校验/force/400ms 防抖/ready 语义、初始 query/路由 watcher/`settingsTab`、切 tab/关闭/卸载前冲刷均未改。根工厂 944→914 行，新增 lifecycle 模块 67 行；未新增公共 UI 组件或依赖。
- 测试：新增 5 个 spec / 26 个用例：`src/renderer/src/composables/useAutoSaveConfig.spec.ts`（7）、`src/renderer/src/views/settings/state/navigationState.spec.ts`（11）、`src/renderer/src/views/settings/state/lifecycle.spec.ts`（3）、`src/renderer/src/views/settings/settingsState.spec.ts`（2，330 个公共 key 顺序 + 端口接线）、`tests/settingsStateIntegration.spec.ts`（3，真实根工厂与域状态下初始深链、切 tab 冲刷与关闭前等待保存）。`tests/fixtures/settingsStateReturnKeys.ts` 固定根工厂返回 key 顺序；全量 302 文件 / 2074 用例通过。
- 验证：SET-02 后运行 `npm run format:check`、`npm run lint:check`、`npm run typecheck`、`npm run check:structure`、`npm test`（全量 302 文件 / 2074 用例）、`npm run check:docs` 与 `npx electron-vite build` 均通过；`npm run check:docs` 复跑全量测试并确认文档计数一致。
- 未修复缺口：SET-01 报告的 macOS 原生关闭、`refreshManagedProfile`/配置导出/服务商卡片保存未统一等待、服务商/模型持久化接缝、`configChanged` 本地不监听、`settingsContentRef` 未接回模板、`settingsTab` 不更新 query 均未在本轮改变。服务商卡片显式保存、托管配置/同步/导入和 `configChanged` 的完整自动化测试也未在首刀中补齐；下一步若继续需另行评审边界或先补这些行为测试。

#### SET-03 当前实现记录

- 行为决策：用户明确选择“统一全部写协议”（允许行为修正），而非只做行为保持的边界抽取。
- 写协议：新增 `src/renderer/src/views/settings/state/modelPersistence.ts`，提供稳定的 `run` 端口：先通过 `flushAutoSave` 冲刷当前挂起自动保存，再把显式写入排入同一 auto-save 队列。根工厂创建端口并同时传给 providerState 与 autoSaveState，autoSaveState 初始化时绑定 `flushAutoSave`/`enqueueAutoSave`。服务商卡片保存/移除与聊天默认模型选择均改走该端口；卡片显式写入前不再能越过 pending 的 model kind 写入。
- 快照修复：聊天模型选择不再调用 `rememberAutoSaveState('model')`，model 快照只在真实的完整 kind 冲刷后更新，未落盘的 model 字段不会被部分写入标记为已保存；移除已无使用方的 `rememberSaved` 快照刷新能力。`aiModels`/`initialModelConfigs`/`modelConfigSources` 与 `io.lastChatModelState` 的局部更新保留。
- 兼容性：`createSettingsState()` 仍返回 330 个 key 且顺序不变；卡片自定义名称/地址、模型目录校验、成功/失败 Toast、显式保存与还原、移除确认、`reloadConfig`/provider 刷新、卡片字段不进入 auto-save signature 均保留；主进程 `saveChain` 与 `patchConfig` 合并未改；不新增公共 UI 组件或依赖。行为变化：卡片保存/移除与聊天模型选择前会先落盘当前 pending 自动保存，聊天模型选择后的未落盘字段不会再被快照去重丢弃。
- 测试：新增 `src/renderer/src/views/settings/state/providerState.spec.ts`（9，卡片保存/移除/还原/校验/失败）与 `state/modelPersistence.spec.ts`（2，未绑定直写与 flush→enqueue 顺序）；`tests/settingsStateIntegration.spec.ts` 增加 4 个用例（聊天模型选择、pending model 字段先落盘、卡片保存前冲刷、移除已保存服务商前冲刷），共新增 15 个用例。全量 304 文件 / 2089 用例通过。
- 验证：SET-03 后运行 `npm run format:check`、`npm run lint:check`、`npm run typecheck`、`npm run check:structure`、`npm test`（全量 304 文件 / 2089 用例）、`npm run check:docs` 与 `npx electron-vite build` 均通过；`npm run check:docs` 复跑全量测试并确认文档计数一致。
- 未修复缺口：macOS 原生关闭、`refreshManagedProfile` 与配置导出等待、`configChanged` 本地监听、`settingsContentRef` 未接回模板、`settingsTab` 不更新 query 仍未处理；托管配置/同步/导入和 `configChanged` 的完整自动化测试也仍待后续边界。

#### SET-04 当前实现记录

- 行为决策：用户选择“同步/导入/托管配置守卫与等待修复”，批准修复 `refreshManagedProfile`、`exportSettingsConfig` 的冲刷/等待不一致。
- 等待修复：`refreshManagedProfile` 在调用 `managedProfileRefresh` 前新增 `await flush(true)`；`exportSettingsConfig` 在调用 `configExport` 前新增 `await flushAutoSave(true)`。与现有强制冲刷流程一致，flush 结果不阻断后续动作，错误反馈仍由 `force=true` 路径负责。
- 守卫：新增 `src/renderer/src/views/settings/state/syncState.spec.ts`（5，同步预览前冲刷、确认同步不重复冲刷并等待 `reloadConfig`/整页重载定时、托管配置应用/清除/立即同步前冲刷）与 `state/actionsState.spec.ts`（3，导出前冲刷、导入选择不写配置、导入应用前冲刷并 `reloadConfig`/整页重载定时）。测试用未决 flush Promise 验证真正等待；根工厂的 flush 注入由既有 `settingsState.spec.ts` 覆盖。
- 兼容性：`createSettingsState()` 返回 330 个 key/顺序不变；`syncBusy`/`managedProfileBusy`/`configTransferBusy` 门控、成功/失败 Toast、成功后的 `reloadConfig` 与 600/800ms 整页重载、主进程 `saveChain`/patch 合并及卡片显式保存语义保留；确认同步仍依赖预览前的冲刷、不重复 flush。行为变化：配置导出与托管配置「立即同步」现在先保存当前挂起的自动保存，再进入原 IPC。
- 测试：新增 2 个 spec 文件 / 8 个用例；全量 306 文件 / 2097 用例通过。
- 验证：SET-04 后运行 `npm run format:check`、`npm run lint:check`、`npm run typecheck`、`npm run check:structure`、`npm test`（全量 306 文件 / 2097 用例）、`npm run check:docs` 与 `npx electron-vite build` 均通过；`npm run check:docs` 复跑全量测试并确认文档计数一致。
- 未修复缺口：macOS 原生关闭、`configChanged` 本地监听、`settingsContentRef` 未接回模板、`settingsTab` 不更新 query 仍未处理；本轮守卫在 state factory 层，真实设置窗口的完整 UI/E2E 验证尚未执行。

#### SET-05 当前实现记录

- 行为决策：用户选择“本地未保存优先”的字段/字段组级合并策略；仅自动保存管理的 7 个 kind 进入合并，服务商卡片、图床等显式草稿保持不自动覆盖。
- 合并协议：新增 `src/renderer/src/views/settings/state/autoSaveExternalMerge.ts`（基线/本地/外部三向字段/字段组合并）与 `state/autoSaveExternalEntries.ts`（7 个 kind 的字段映射与外部取值/本地应用）。`useAutoSaveConfig` 暴露 `getSavedState`/`setSavedState` 供合并推进基线；根工厂在 `autosaveState` 创建时订阅 `configChanged`，读取最新配置后按 kind 合并，跳过 section 不完整的配置并保留本地状态，未就绪前不处理事件。
- 行为：外部改动刷新本地与基线一致的字段；本地未保存的字段保留，外部同字段冲突不覆盖本地（合并函数返回冲突路径供测试断言）；基线推进到最新外部配置，使下一次自动保存只把本地未保存/冲突字段带回配置。应用外部配置期间抑制聊天模型选择的自动写入，避免外部 provider 变化触发本地模型补写；不因合并写回配置。`lifecycle` 卸载时先移除 `configChanged` 监听，再 dispose navigation、最后冲刷。
- 兼容性：`createSettingsState()` 仍返回 330 个 key 且顺序不变；非自动保存字段（包括服务商卡片/图床草稿）不自动刷新；现有 flush、校验、Toast、服务商/模型保存协议与主进程 `saveChain` 合并均未改；未新增公共 UI 组件或依赖，也未新增 IPC channel。
- 守卫：新增 `src/renderer/src/views/settings/state/autoSaveExternalMerge.spec.ts`（4，算法/冲突/基线 payload）与 `tests/settingsExternalConfig.spec.ts`（7，真实根工厂外部事件、清洁字段应用与无回写、冲突本地优先、卡片草稿隔离、外部 provider 变化不触发模型补写、不完整 section 跳过、其余 kind 应用与卸载清理）；`useAutoSaveConfig.spec.ts` 增加 1 例基线读写。`lifecycle.spec.ts` 更新卸载顺序断言。共新增 12 个用例（含 2 个新 spec 文件）；全量 308 文件 / 2109 用例通过。
- 验证：SET-05 后运行 `npm run format:check`、`npm run lint:check`、`npm run typecheck`、`npm run check:structure`、`npm test`（全量 308 文件 / 2109 用例）、`npm run check:docs` 与 `npx electron-vite build` 均通过；`npm run check:docs` 复跑全量测试并确认文档计数一致。
- 既有边界：macOS 原生关闭、`settingsContentRef` 未接回模板、`settingsTab` 不更新 query 仍未处理；服务商卡片/图床等显式数据不自动刷新。复杂对象字段（`notifications`、`shortcuts`、`audit.rules`、`editor` 等）按字段组整体做冲突判断，组内任一字段本地未保存时整组保留本地，外部对同组其他子字段的更新不会在本轮合并。`configChanged` 到达前已经排入主进程 `saveChain` 的本地写入仍按最后写入者生效，本轮未改主进程写入协议；公开配置 `ai.retry.baseDelayMs` 与自动保存 payload `base_delay_ms` 的形状差异已在外部合并读取中兼容，初始加载路径未在本轮调整。

#### SET-06 当前实现记录

- 范围：用户一次选择“设置低风险收尾 / macOS 原生关闭握手 / SET-05 合并细化”三项，合并为一个 SET-06 批次实施；没有新增公共 UI 组件或依赖。
- 低风险收尾：`index.vue` setup 解构 `settingsContentRef`；`settingsState.ts` 将 `navigationState` 的该 ref 追加为第 331 个返回 key（原 330 个 key 与顺序不变），并同步 `tests/fixtures/settingsStateReturnKeys.ts`；`navigationState` 的 `settingsTab` 处理在切换标签后调用 `syncTabQuery()`；`normalizeAiRetryConfig` 同时读取公开配置的 `baseDelayMs` 与持久化 `base_delay_ms`。
- macOS 关闭握手：主进程在设置窗口 `close` 事件上用 `createSettingsCloseGuard` 拦截 macOS 原生关闭，发送新事件 `settingsCloseRequested`（`settings-close-requested`）；渲染层 `autosaveState` 监听 `onSettingsCloseRequested`，等待在途外部合并与 `flushAutoSave(true)` 后调用 `windowClose`。`windowClose`/`returnToApp` 在关闭设置窗口时调用 `allowSettingsWindowClose()` 绕过二次握手；应用退出（`isQuitting`）与非 macOS 直接放行，3s 超时兜底关闭。新监听器由 `lifecycle` 在卸载时注销。契约事件/监听器 18→19，二者追加在 `compatOrder` 末尾；方法通道保持 352，renderer 显式导出 371 项。
- 合并细化：`autoSaveExternalEntries.ts` 将 `notifications`、`app.shortcuts`、`database.audit.rules`、`database.editor`、`ai.agent.scenario_models`、`ai.local` 由整对象叶子拆成子字段条目（已知 key 全量覆盖；数组字段仍整体合并）。`useAutoSaveConfig` 新增 `beforeFlush` 钩子，`autosaveState` 在每次 flush 构建 payload 前等待 `externalConfigSyncChain`，减少外部合并与本地保存交错；关闭流程同样等待在途合并。
- 兼容性：根工厂返回 key 330→331（新增 `settingsContentRef`）；自动保存 7 个 kind 的 payload 字段/校验/防抖/Toast、显式卡片保存与主进程 `saveChain` 不变；合并不写回配置，本地未保存优先仍在；IPC 方法通道不变。
- 守卫：新增 `index.spec.ts`（模板 ref 绑定，1 例）、`settingsCloseGuard.spec.ts`（原生关闭状态机，4 例）、`tests/settingsClose.spec.ts`（关闭前 flush、失败仍关闭、监听器卸载，3 例）；扩展 `settingsExternalConfig.spec.ts` +3（通知与快捷键子字段、审计规则与编辑器子字段、在途合并等待）、`useAutoSaveConfig.spec.ts` +1（beforeFlush 顺序）、`tests/ipcRegistration.spec.ts` +1（设置窗口 windowClose 握手），并更新 `navigationState`/`aiBehavior`/`lifecycle` 断言。共新增 3 个 spec 文件（8 例）与 3 个既有 spec（5 例），全量 311 文件 / 2122 用例通过。
- 验证：SET-06 后运行 `npm run format:check`、`npm run lint:check`、`npm run typecheck`、`npm run check:structure`、`npm test`（全量 311 文件 / 2122 用例）、`npm run check:docs` 与 `npx electron-vite build` 均通过；`npm run check:docs` 复跑全量测试并确认文档计数一致。
- 既有边界：应用退出（`app.quit`/退出菜单触发的关闭）与系统强制终止仍越过设置窗口关闭握手；macOS 原生路径在当前 Linux 环境无法人工实测，由关闭状态机、IPC 注册/桥接和渲染层流程守卫覆盖；`patchConfig` 已开始执行之后到达的外部写入、或本地 flush 构建 payload 后到达的外部事件仍遵循主进程最后写入者语义；数组字段继续作为整体参与三向合并，复杂对象按已知 key 拆分。

#### SET-07 当前实现记录

- 范围：按用户一次选择“应用退出握手 / 主进程并发写入保护 / 数组合并细化”三项，合并为一个 SET-07 批次实施；没有新增公共 UI 组件或依赖。
- 应用退出握手：`settingsCloseGuard.ts` 新增跨平台 `requestClose()`，`pending` 状态优先于 `isQuitting` 防止冲刷中提前关闭；新增 `settingsQuitCoordinator.ts` 在 `before-quit` 时拦截一次 `app.quit()`，请求设置窗口冲刷并在其 `closed` 后恢复 `app.quit()`；`windows` 导出 `holdQuitForSettingsFlush()`，`main/index.ts` 在设置 `isQuitting`/清理前调用，并以 `quitCleanupStarted` 保证清理只执行一次。菜单/托盘/主窗口关闭等触发 `app.quit()` 的路径都走同一握手；渲染层失联沿用 3s 兜底。
- 并发差量写入：新增 `configDelta.ts` 计算 `base → payload` 的叶子级差量；`patchConfig(partial, base?)` 在提供基线时只把差量合并进主进程最新配置，IPC handler 透传第二个参数。`useAutoSaveConfig` 将 kind 传给 `save`，`autosaveState` 把该 kind 上次保存/合并基线 JSON 解析后作为基线传入；保存完成时若基线版本在等待期间被外部合并推进，则不把旧快照写回基线。
- 数组合并：`AutoSaveMergeEntry` 新增 `arrayKey`（`'value'` 或取键函数）与 `arrayMax`；`fallback.models`、工具 allowlist、本地 allow/block、工具 grants 与 SQL `databases` 按值合并，SQL `script_types` 按 `name` 合并。仅双方都相对基线改动时进入元素合并；本地元素优先，冲突记录到 `[...path, key]`，结果保留本地顺序并追加外部新增；空/重复标识、越界数量回退到本地整数组。`fallback.models` 上限 5、工具列表上限 `AI_TOOL_ALLOWLIST_MAX`。
- 兼容性：未新增 IPC channel/event（仍 352 个方法通道、19 个事件/监听器）；根工厂返回 key 仍为 331；自动保存仍完整构建 payload，差量只在主进程应用；provider 卡片、聊天模型选择、托管配置/导入导出等显式写入不传基线，保持既有最后写入语义；配置校验、Toast、本地优先与草稿隔离不变。
- 守卫：新增 `settingsQuitCoordinator.spec.ts`（4）与 `configDelta.spec.ts`（3）；扩展 `settingsCloseGuard.spec.ts`（+2）、`configStore.spec.ts`（+1）、`autoSaveExternalMerge.spec.ts`（+4）、`settingsExternalConfig.spec.ts`（+1）、`settingsStateIntegration.spec.ts`（+1）、`useAutoSaveConfig.spec.ts`（+1）。共新增 2 个 spec 文件（7 例）与 6 个既有 spec（10 例），全量 313 文件 / 2139 用例通过。
- 验证：SET-07 后运行 `npm run format:check`、`npm run lint:check`、`npm run typecheck`、`npm run check:structure`、`npm test`（全量 313 文件 / 2139 用例）、`npm run check:docs` 与 `npx electron-vite build` 均通过；`npm run check:docs` 复跑全量测试并确认文档计数一致。
- 既有边界：绕过 `before-quit` 的 `app.exit()`、系统强制终止或注销/关机等场景仍无法保证设置保存；macOS/Windows 真实退出交互无法在当前 Linux 环境人工验收；显式写入（provider 卡片、模型选择、托管配置/导入导出等）不带基线，按最后写入生效；差量合并不支持删除对象键（与既有 `mergeConfig` 一致）；未及在 renderer 处理的外部数组改动若和本地数组保存竞态，主进程仍按整数组替换该字段；数组元素替换按值/name 视为移除+新增，合并后可能保留双方意图。

#### SET-08 当前实现记录

- 范围：按用户一次选择“显式写入基线保护 / 主进程数组竞态保护”两项，合并为一个 SET-08 批次实施；未新增公共 UI 组件、依赖、IPC channel/event 或根工厂返回 key（仍 331 个）。IPC-PERF-01 的测量基础设施在下一节单独记录。
- 共享数组规则：新增 `src/shared/configArrayMerge.ts`，统一数组标识与上限：`ai.fallback.models`（按值、上限 5）、`ai.agent.tool_allowlist` / `mcp_tool_grants` / `tool_grants`、`ai.local.allow_tools` / `block_tools`（按值、工具上限）、`sql_generator.databases`（按值）、`sql_generator.script_types`（按 `name`）、`ai.custom_providers`（按 `id`、上限 20）；`sameConfigValue` 与 `mergeConfigArrayValues` 的本地优先/保留本地顺序/追加外部新增/空或重复标识与超限回退整体语义收敛到共享模块。`autoSaveExternalEntries.ts` 从共享规则表派生自动保存条目的 `arrayKey`/`arrayMax`；`configDelta.ts` 的三向数组处理也复用同一模块。
- 显式写入基线：`modelPersistence.getSavedModelState` 暴露当前 model kind 的已保存快照；聊天模型选择在 flush 后读取该 provider 基线与 `cloneModelMap()` 模型基线，调用 `patchConfig(payload, base)`。`providerState` 为卡片保存/移除记录 keys、base_urls、models、fallback 与内部 `savedCustomProviders` 基线，并在 `modelPersistence.run` 冲刷后的回调内读取模型 provider 基线、计算下一个 provider；成功/刷新后用最新 provider 名称或写后状态同步 `savedCustomProviders`，避免把完整服务商数组作为无基线覆盖。
- 主进程队列：`saveConfig`/`patchConfig` 共用同一 `saveChain` 排队；`patchConfig` 在队列执行时才用最新 `config` 计算 `buildConfigDelta(base, partial, current)`，因此排队期间到达的外部数组改动可在主进程侧合并，而不是被早先计算的旧整数组覆盖。差量对对象继续递归保留当前独有字段；数组无基线变化时省略，当前与基线不同时按共享规则做元素合并，合并失败或超限回退本地数组。
- 兼容性与边界：provider 卡片/聊天模型选择之外的设置显式写入仍只发送窄字段（不新增基线），托管配置、导入导出等全量操作继续显式覆盖；reverse race 仍存在（外部改动在 main handler 执行后才到达）；差量不支持删除对象键，数组按标识合并的替换语义与 SET-07 相同。配置校验、Toast、草稿隔离与自动保存 7 kind 行为不变。
- 守卫：扩展 4 个既有 spec（共 +6 例）：`modelPersistence.spec.ts` +1（已保存模型快照读取）、`providerState.spec.ts` +1（使用 model-kind provider 基线）并补齐卡片保存/移除的基线断言与 `savedCustomProviders` 同步断言、`configDelta.spec.ts` +2（当前配置数组合并与 custom providers 合并）、`configStore.spec.ts` +2（队列竞争下的 fallback models 合并与 custom providers 合并）；同步更新 `settingsStateIntegration.spec.ts` 的聊天模型选择基线断言。SET-08 合并验收（含 IPC-PERF-01 的 1 个新 spec / 5 例）后全量 **314 文件 / 2150 用例**通过。
- 验证：与 IPC-PERF-01 合并后运行 `npm run format:check`、`npm run lint:check`、`npm run typecheck`、`npm run check:structure`、`npm test`（全量 314 文件 / 2150 用例）、`npm run check:docs` 与 `npx electron-vite build` 均通过；`npm run check:docs` 复跑全量测试并确认文档计数一致。

#### IPC-PERF-01 / IPC-PERF-02：批量化与大对象传输

**IPC-PERF-01** 在开发/测试环境记录 channel 名、调用次数、payload byte size、p50/p95 延迟和内存，不记录负载内容/密钥；输出 Top 10 热点。

**IPC-PERF-02** 只处理被测量证明值得改的 Top 1–2 channel：

- 重复小请求考虑批量接口；
- 可查询长列表考虑分页/cursor；
- 超大文本/二进制考虑受控 chunk/MessagePort/本地文件引用；
- 小型配置继续使用普通 IPC。

**验收**：同一基准下提供改前/改后延迟、CPU、内存和数据一致性报告；验证取消、错误、超时、sender 校验和跨会话隔离。不要求所有 IPC 都变成流。

**IPC-PERF-01 当前实现记录**

- 范围：只建立主进程 IPC 负载/频率基线，不改业务 handler 的性能行为，不开始 IPC-PERF-02，不新增或重命名 IPC channel/event（仍 352 个方法通道、19 个事件/监听器）。
- 指标采集：新增 `src/main/ipc/metrics.ts`，`createIpcHandle` 支持可选注入指标对象；在 sender 校验后记录主进程 handler 执行时长、参数与返回数据的 UTF-8 JSON 字节数、错误标记，按 channel 汇总调用次数、请求/响应总字节与平均值、p50/p95（最近秩，每 channel 最多 4,096 个延迟样本，本次未触顶）、总耗时和快照时的进程内存。只保存 channel 名与数字，不保存负载值、错误消息或密钥；sender 校验失败不记录；事件流不在本轮范围内。指标模式由 `NTB_IPC_METRICS_FILE` 显式启用，可选 `NTB_IPC_METRICS_INTERVAL_MS`（100–60000ms，默认 1000ms）周期性写入 JSON，正常运行时对象为 `null`，不进入计时或序列化路径。
- 基线脚本：新增 `scripts/ipc-baseline.ts` 与 `npm run bench:ipc`（支持 `--build`；`out/` 缺失时也会自动构建），用隔离四个 XDG 目录与临时文件启动 hidden Electron/CDP；冷启动后对 11 个只读通道各 50 次真实 renderer→preload→main 调用（含 `get-config`、只读查询与目录查询），输出按 `totalms` 排序的 Top 10 和进程内存。脚本不接触 5173 开发实例或数据库容器；临时指标文件随隔离目录清理。
- 基线结果：本次本机样本（Linux x64、Node v24.24.0、Electron 41.2.0、NToolBox 1.4.1，含冷启动）Top 热点为 `get-ai-providers`（50 次、total 111.185ms、p50 2.012ms、p95 3.510ms、平均响应 13,460B）、`search-directory`（79.162ms、平均响应 8,164B）与 `read-directory`（54.427ms、平均响应 6,923B）；启动单次通道 `skills-list`（27.238ms、55,046B）与 `ai-detect-local-models`（23.365ms）进入 Top 10；快照时进程 RSS 252.3MiB、heapUsed 25.4MiB。完整环境、口径、Top 10 与限制见 [IPC 基线报告](./engineering-baselines/ipc-performance.md)。
- 守卫与验证：新增 `src/main/ipc/metrics.spec.ts`（5 例：聚合/百分位/Top 排序、成功与失败的指标记录不含负载值、拒绝不受信任 sender、字节工具、快照写入不含负载值）。与 SET-08 合并后运行 `npm run format:check`、`npm run lint:check`、`npm run typecheck`、`npm run check:structure`、`npm test`（全量 314 文件 / 2150 用例）、`npm run check:docs`、`npm run bench:ipc` 与 `npx electron-vite build` 均通过；`check:docs` 复跑全量测试并确认计数一致。
- 边界：指标是主进程 handler 延迟，不包含 Electron IPC 传输/序列化、渲染层排队与事件通道；内存是进程级；冷启动样本含启动 IPC 与后台噪声；同日最终构建复跑一次后 Top 10 通道集合相同，但 totalms / heapUsed 有波动（`get-ai-providers` 116.411ms、`search-directory` 59.632ms、RSS 253.6MiB），基线用于候选和量级判断而非精确阈值；脚本/指标模式仅用于隔离开发/测试测量，不是 CI 门禁或生产承诺。当时尚未对任何热点做优化或设定优化目标；后续见下条 IPC-PERF-02 记录。

**IPC-PERF-02 当前实现记录（2026-12-22）**

- 复测选择：同脚本、同环境做改前 3 轮与改后 3 轮，改前每轮 Top 3 排序均为 `get-ai-providers` > `search-directory` > `read-directory`，据此只优化 Top 2，不扩展为全部 IPC 的批量化/流式化。`read-directory` 保持原样，改后成为采样中最大的 totalms 通道，留待后续评审。
- `get-ai-providers`：`services/ai/index.ts` 新增按配置对象身份（WeakMap）+ provider 环境变量存在性签名的目录缓存，返回 `structuredClone` 隔离调用方，配置 store 替换配置对象时自然失效；`agent/chat.ts` 使用该缓存。改前/改后中位总 handler 时间 107.397→11.387ms（−89.4%），p95 2.785→0.160ms，handler CPU 124.411→12.423ms。
- `search-directory`：`ipc/handlers/files.ts` 对每个目录中即将消费的匹配条目做滑动 8 项 `stat` 预取，仍按原顺序消费、每个目录结束前删除任务；保留 `visited`/排序/`limit=500`/截断、不可读条目跳过与错误隔离。中位 total 62.141→27.882ms（−55.1%），p95 1.718→0.830ms，handler CPU 79.714→42.646ms。未新增并发遍历、批量 IPC 或分页协议。
- 指标基础设施：`ipc/metrics.ts` 与 `ipc/moduleRuntime.ts` 增加 per-channel/进程 CPU 字段（`process.cpuUsage` 在 handler 计时区间外采样），`scripts/ipc-baseline.ts` 输出 CPU；`metrics.spec.ts` 已同步。正常未开启指标时不采样/不序列化。
- 验证与一致性：新增 `ipc/handlers/files.spec.ts` 4 例（递归形态、目录大小/损坏符号链接错误、500 截断、base path 拒绝），`aiProviders.spec.ts` +2 例（clone/配置快照隔离、环境变量存在性失效）；定向 5 spec/30 例通过，最终全量 **316 文件 / 2158 用例**通过。未新增/重命名 IPC channel 或 event（仍 352 方法通道、19 事件/监听器），sender 校验不变；无新增取消/超时/backpressure 接口，该项对普通 invoke 优化不适用。
- 内存与边界：after 三轮 RSS 249.2–249.3MiB（before 253.7–254.9MiB）、heapUsed 29.7–29.8MiB（before 25.6–35.2MiB），仅记录、不作收益承诺；缓存只保留当前配置的目录副本，不保存环境变量值/负载。改前/改后数字、三轮明细、误用边界与限制见 [IPC-PERF-02 报告](./engineering-baselines/ipc-perf-02.md)。未设定后续阈值。

#### BUNDLE-01 / BUNDLE-02 / BUNDLE-03：首屏和重型模块

- BUNDLE-01 输出当前 renderer entry、页面 chunk、主要依赖 chunk 的大小和加载链路基线；确认 routes 已 lazy-load，避免重复实施路由级拆包。
- BUNDLE-02 对 MathJax、Markdown、highlight 分别定义触发条件，验证进入相关页面/功能时才加载；不破坏离线使用、HTML 净化和语法高亮。
- BUNDLE-03 Office 导出 Skill handler 当前是独立动态加载路径；验证构建 chunk/import trace。若已按需加载，则关闭该项，不改代码；如仍进入启动 bundle，再做定向拆分。

**验收**：用 build manifest/chunk report 和真实 route navigation 验证；设定目标 chunk 相对基线下降值前，先确定可测口径；加载失败给出可恢复错误。

**BUNDLE-01 当前实现记录（2026-12-22）**

- 范围：只为 renderer 构建增加 `NTB_BUILD_MANIFEST=1`（`electron.vite.config.ts`）并新增 `scripts/bundle-baseline.ts`（`npm run bench:bundle`）；解析 manifest 静态闭包并在隔离 hidden Electron 中执行真实路由导航（关闭 Network 缓存、捕获 JS 请求）。不修改路由、组件或 chunk 拆分，不实施 BUNDLE-02/03。
- 结果：37/37 个 view 都是 dynamic entry、缺失 0、entry 静态闭包页面文件 0；entry `assets/index-CAiNoZE9.js` 1,251,004B、静态 imports 0、CSS 186.5KiB；37 个页面 chunk 合计 7,082.9KiB。最重页面为 `wechat-formatter` 2,606.7KiB（静态依赖 2,077.4KiB）、`database` 1,393.9KiB、`settings` 704.9KiB；`markdown` 页面只有 64.3KiB 但静态依赖 2,081.3KiB。主要依赖中 `cynefin` 1,273.9KiB、`codemirror` 1,063.9KiB、`cytoscape.esm` 950.6KiB 为静态，`mermaid.core` 1,098.8KiB 与 `katex` 472.9KiB 为动态。
- 真实导航：13 条样本路由全部通过；初始只加载 2 个 JS（entry + `dashboard` 页面）与 1/37 页面 chunk，导航后累计 13/37，每次均加载目标页面 chunk；`/chat`、`/database` 各新增 12 个 JS 资源。完整页面/依赖表、方法、限制见 [BUNDLE-01 基线报告](./engineering-baselines/bundle-routes-baseline.md)。
- 验证与边界：manifest 只在测量构建产生，正常构建不输出 `.vite/manifest.json`；未做 chunk 下降目标、gzip/执行时间、所有 37 条路由的真实导航或加载失败注入恢复测试，BUNDLE-02/03 仍待评审。全量门禁 **316 文件 / 2158 用例**通过；构建与类型/lint/format 结果见本批次验证记录。

**BUNDLE-02 / BUNDLE-03 当前实现记录（2026-12-22）**

- BUNDLE-02：移除 `marked`、`DOMPurify`、`highlight.js/lib/common`、`mathjax-full` 的 renderer 静态 import（含微信专用 `wechatMarkdown.ts`），在首次 Markdown/微信排版渲染、首次代码高亮、首次非空公式转换时动态 import；loading/失败/重试状态与转义/原文兜底已补齐，`yaml-editor` 状态栏增加加载提示。加载失败会清空缓存 Promise 以便重试。
- 测量（manifest 测量构建 + 13 条真实路由）：entry JS 1,251,004→1,251,756 B，entry CSS 186.5→188.2 KiB；37 个页面 chunk 合计 7,082.9→4,630.0 KiB（−34.6%）；37/37 路由仍为动态入口。markdown 页面静态闭包 2,145.6→1,194.3 KiB，wechat-formatter 4,684.1→1,269.3 KiB（页面 chunk 2,606.7→145.3 KiB），yaml-editor 985.8→162.5 KiB。新增动态块包括 `marked` 63.0 KiB、`DOMPurify` 66.0 KiB、`highlight.js/lib/common` 340.9 KiB；MathJax 的 `svg` 1,470.7 KiB、`AllPackages` 367.5 KiB 等不再进入微信页面静态闭包。两个 markdown/wechat 页面仍有 CodeMirror 1,063.9 KiB 静态依赖，不属本轮范围。
- BUNDLE-03：registry 的三个 Office 条目改为 `lazyHandler` + 动态 handler 导入，并发缓存/失败重置/非函数校验内置；main 入口不再执行 `require("docx")`、`require("pptxgenjs")`、`require("exceljs")`，生成 `out/main/chunks/handler-*.js`（2,414/2,161/2,179 B）。构建后以 Node 直接执行三个 chunk 生成真实 docx/pptx/xlsx（均 success、`PK` 文件头），并新增 registry 生成 docx 测试。
- 验证：BUNDLE 相关新增 6 个 spec/23 例（含 `wechatMarkdown.lazy` 3 例），导入 mock 断言 import 不加载、首次使用加载、失败后恢复，真实库渲染断言净化/高亮/公式输出；最终全量 **331 文件 / 2219 用例**通过，`test:e2e` 与最终构建通过，构建后无测量 manifest。完整数据、触发矩阵和边界见 [BUNDLE-02/03 实现报告](./engineering-baselines/bundle-lazy-loading.md)。

#### MOTION-01 / MOTION-02：动效与无障碍

- MOTION-01 清点 `transition/animation` duration、是否触发布局、是否受 `prefers-reduced-motion` 覆盖；标记必要的长动画例外。
- MOTION-02 常规微交互收敛到 ≤250ms；布局位置变化优先 transform/opacity；保留当前已经实现的 reduced-motion 规则并补齐漏网项。

**验收**：动效审计清单无未知项；所有非例外 >250ms 有产品理由；开启减少动态效果时页面可完成相同操作且无闪烁/布局跳变。

**MOTION-01 当前审计记录（2026-12-22）**

- 只做静态审计，未修改生产代码、测试、构建或文档计数；未启动 Electron/未运行 reduced-motion 交互验证，未开始 MOTION-02。
- 扫描 297 个 css/scss/vue 文件，93 个含动效；359 条 declaration（313 transition + 46 animation，350 有效/9 条无效复合 token）。有效 transition 无 >250ms；22 条 >250ms 全部为 animation（20 条无限循环 + `slideDown` 300ms 与定位高亮 1600ms 两条单次）。304 条 transition 中应 185 条（60.9%）可触发布局、168 条使用 `all`。
- reduced-motion：304 条 transition 由全局 token 降为 1ms（非 none）；46 条 animation 中 28 条被全局 token 覆盖、3 条本地 `none`、5 条仅减慢仍无限、10 条未覆盖；`--spinner-duration` 未被全局 reduced token 覆盖；另记录 7 处 JS 平滑滚动、xterm/CodeMirror 直接样式的缺口。完整清单与 MOTION-02 建议见 [MOTION-01 审计报告](./engineering-audits/motion-transition-audit.md)；本轮未实现整改/例外确认。

**MOTION-02 当前实现记录（2026-12-22）**

- 9 条无效 `property var(--transition-*)` 全部修正；`--transition-fast/normal/slow` 改为显式视觉属性列表（不再含 `all`），reduced-motion 下为 `none`；`--spinner-duration` 在 reduced-motion 下为 `0s`。
- 补齐 Toast、ImagePreview、UpdateDialog、extensions、error-toast、chat、database、image-hosting、image-viewer、sql-generator 等 spinner 的本地 `animation: none`，并把 5 个仅减慢仍无限的动画改为停止；`error-toast` 的 `slideDown` 从 300ms 收到 220ms。设置搜索高亮 1.6s 保留为有静态 outline 兜底的产品例外。
- 最终扫描 **359 条声明（313 transition + 46 animation），有效 359/无效 0，transition 含 `all` 0 条**；无 transition >250ms；剩余 21 条 >250ms 均为功能 animation（20 个加载/运行/思考/流式指示 + 搜索高亮），均有 reduced-motion 停止/静态兜底。xterm 滚动条与 CodeMirror 光标闪烁通过 CSS 覆盖关闭；布局宽度/进度条/拖拽柄/`grid-template-rows` 折叠等保留为显式例外。
- 7 处 JS `scrollTo/scrollIntoView smooth`（chat message list 2、markdown workspace 2、settings actions 2、wechat formatter 1）增加 reduced-motion→`auto` 守卫。新增 `tests/motionPolicy.spec.ts` 2 例守卫 `all` 与复合 token 拼接。最终全量 **331 文件 / 2219 用例**、`test:e2e` 与正常构建通过；未做真实 OS reduced-motion 的逐页人工动画验收。详见 [MOTION-02 整改报告](./engineering-baselines/motion-02-remediation.md)。

### E-P2：启动、扩展效率与长期内存

#### START-01 / START-02：启动初始化

- START-01 给 cold start 增加可重复测量点：storage layout、config/crypto、SQLite、模块注册、MCP/CLI、窗口显示、首屏可交互。
- 画出依赖 DAG，标记必须串行、可并行、失败可降级节点。
- START-02 仅并行化无依赖工作；移除没有产品理由的 splash hard wait。

**验收**：至少 20 次 cold start 记录 p50/p95；目标改进值需根据基线评审确定；storage/key/config 未准备好时不启动依赖服务；没有空白页/数据竞争/丢配置。

**START-01 当前实现记录（2026-12-22）**

- 范围：只增加可重复测量点、静态依赖 DAG 和冷启动基线，不优化初始化、不并行化、不修改 splash/窗口显示时序；START-02 仍待评审。新增 `src/main/utils/startupTrace.ts`（`NTB_STARTUP_TRACE_FILE` opt-in，100ms JSON flush/退出 flush，轻量事件字段）并埋点 main/windows/sqlite；renderer 增加始终开启的轻量 `performance.mark`/data 标记（mounted/route-ready/interactive）。静态审计见 [初始化依赖 DAG](./engineering-baselines/startup-initialization-dag.md)，运行时结果见 [冷启动基线](./engineering-baselines/startup-cold-start-baseline.md)。
- 新增 `scripts/startup-baseline.ts`（`npm run bench:startup`，默认 20 次、visible；支持 `--runs/--hidden/--build/--out`）：预热 config+SQLite 模板，每样本复制 profile、空 cache/state、独立 XDG/端口，等待 marker/必需 trace/窗口 reveal 后经 `windowClose()` 正常退出并校验顺序。20/20 正常退出；必需事件齐全；`storage:end` 早于 `config:start` 20/20，`config:end`（含 key/crypto）早于依赖服务 20/20；MCP/CLI/MCP Server 无失败。
- 本机 visible 样本（Linux x64，i9-9900K，Node v24.24.0，Electron 41.2.0，NToolBox 1.4.1）：renderer 就绪代理 p50 1504.90ms/p95 1530.85ms；`window:shown` 2611.16/2643.56ms；`window:reveal:done` 及可见口径首屏可交互 2722.67/2768.64ms；`app:when-ready:done` 1026.70/1047.47ms。主要阶段 p50：storage 4.59ms、managed profile 5.52ms、config/crypto 8.88ms、IPC 注册 2.82ms、首次 SQLite 77.80ms、MCP 92.34ms、CLI 100.63ms、window init 67.45ms、reveal 1612.98ms。固定 1.5s reveal/splash 等待是可见时间的主因（measurement schedule detail `delay=1500`），本轮未移除。
- 口径边界：template profile 已预热、OS 文件缓存未清空、cache/state 为空；renderer marker 在隐藏窗口阶段靠最多 250ms fallback 设为就绪代理，不等于用户可交互；报告另给可见口径。无像素级空白页/配置写入断言，未覆盖 Windows/macOS/低配/首次安装；本轮未设 START-02 改进目标值。
- 守卫与验证：新增 `startupTrace.spec.ts` 2 例（未启用 no-op、启用后事件/flush 与 detail 过滤）；定向 suite 30 例通过；最终全量 **316 文件 / 2158 用例**通过。脚本另有顺序/完整性校验；`format:check`、`lint:check`、`typecheck`、`check:structure`、`check:docs` 与构建按批次最终记录复跑（见下方本轮合并验证）。

**START-02 当前实现记录（2026-12-22）**

- 本轮评审设定目标：visibleInteractive p50 ≤1,600ms / p95 ≤1,900ms、`window:shown` p50 ≤1,300ms、20/20 `window:renderer-ready` 且 0 timeout、storage→config/crypto→依赖服务顺序校验通过。
- 实现：新增 `rendererReadiness.ts` 轮询 renderer 的 route-ready 属性（15ms/最多 5s、销毁/超时检测）；`windows/index.ts` 移除 1.5s splash 等待和 Linux 60ms 固定延迟，就绪后显示、保留 Linux 两帧绘制守卫再最大化/关闭 splash，并抑制主窗口显示后的迟到 splash；`main/index.ts` 在 config/crypto+IPC 后先创建窗口/菜单/托盘/更新，再并行执行 retention、clipboard 与后台服务，storage→config/crypto→依赖服务顺序不变。`startup-baseline.ts` 增加 readiness 必需事件/阶段。
- 结果：20 次 visible 冷启动全部通过，最终 visibleInteractive **1350.97/1379.22ms**（p50/p95，较 START-01 2722.67/2768.64 下降 50.4%/50.2%），`window:shown` **1112.19/1139.72ms**，renderer interactive 1350.47/1378.62ms，renderer-ready 1111.56/1139.11ms（20/20，timeout 0），`app:when-ready:done` 948.42/974.61ms，`window:init:end` 770.09/796.71ms；所有目标通过。
- 5 次 `--hidden` 冒烟：`window:hidden-ready` p50 1090.88ms，5/5 就绪、0 timeout。最终 20 次可见样本未观测到 splash 显示（其就绪晚于主窗口；由迟到 splash 守卫跳过），本轮未将 splash 显示作为验收目标。
- 边界：本轮同时有 BUNDLE-03 等改动，早期阶段收益无法完全拆分归因；仅 Linux X11 实测，未做像素级空白页/其它平台验证，route marker 缺失时会走 5s 超时兜底但本轮未触发。新增 `rendererReadiness.spec.ts` 4 例；最终全量 **331 文件 / 2219 用例**、`test:e2e` 与正常构建通过。详见 [START-02 实现报告](./engineering-baselines/startup-optimization.md)。

#### DX-01：ToolModule 专用 scaffold

**现状**：`ntb-plugin` CLI 已有插件脚手架；本任务只新增/完善 ToolModule 初始化模板。

**生成内容**：shared module manifest、renderer `module.ts` sidecar、main module sidecar、必要 spec、最小文档和结构守卫注册提示；不生成任意插件运行代码。

**验收**：用 scaffold 新建示例模块可通过 project structure、typecheck、lint、模块注册契约测试；生成物不含未知 IPC、不绕过 disabled module lifecycle；跨平台路径安全。

**DX-01 当前实现记录（2026-12-22）**

- 新增独立 `bin/ntb-module-init.mjs`（纯函数 `createToolModuleScaffold` + 宿主 Node 可执行 CLI）和 `npm run scaffold:module -- <id>` / `ntb-module` 入口；不改变既有 `ntb-plugin` 插件脚手架行为，无新增依赖。
- 生成 shared 清单与契约 spec、renderer `views/<domain>/index.vue` + `module.ts`、main sidecar、最小 README；不自动改注册表（stdout/README 输出 shared/main 注册步骤，视图由现有 glob 自动发现）。生成模块默认非 core、无 skills/capabilities/dependencies/trayGroup、无 IPC/技能/能力或任意插件运行时代码。
- 安全校验：id/视图目录/route/显示名/菜单组白名单，拒绝 `..`、绝对/相对逃逸、反斜杠、查询串、符号链接逃逸；目标必须是带 package name 与结构文件的 NToolBox 源码根；拒绝覆盖无关视图文件/带其它 moduleId 的视图/其它模块 id 冲突；`--force` 也不覆盖符号链接与无关内容。
- 验证：新增 `src/shared/toolModuleScaffold.spec.ts` 11 例；通过最终版 CLI 实际生成 `dx01-verify` 临时模块并按提示注册后，`check:structure` 14 例、6 个结构/注册契约 spec 45 例、`typecheck`、`lint:check`、临时全量测试 333 files/2232 cases 通过；删除临时模块/注册行后最终全量 **337 文件 / 2279 用例**通过。未运行 Electron UI/e2e 验证生成页面，CLI 根识别锚点与当前注册表耦合。详见 [DX-01 实现报告](./engineering-baselines/tool-module-scaffold.md)。

#### MCP-01 / MCP-02：MCP 写/破坏操作 eval

- MCP-01 先盘点现有 tool risk、approval、MCP audit 和 agent eval 覆盖，形成风险×授权矩阵。
- MCP-02 对 read/write/destructive、拒绝、超时、连接禁用、allow-once/session/persistent grant（若功能支持）及提示注入加入可重复测试。

**验收**：新 MCP 工具必须声明风险；写/破坏能力无法绕过主进程审批/审计；eval 不依赖真实服务、账号或生产凭据；加入工具策略回归前后比较。

**MCP-01 审计与 MCP-02 实现记录（2026-12-22）**

- MCP-01 只做静态审计与定向测试（13 个相关文件/192 例通过），产出风险×授权矩阵、绕过路径、审计/超时/注入现状与测试缺口，见 [MCP-01 审计报告](./engineering-audits/mcp-risk-authorization-audit.md)。关键发现：MCP 此前全为 write，`high-risk`/`auto` 不审批；`skills-execute` 等直接执行路径可绕过审批；会话授权实为单次运行；MCP 描述注入与调用取消未防护。
- Lead 决策与 MCP-02 实现：远程 MCP 自报风险不可信，所有 `mcp__*` 统一按 **destructive**（忽略 readOnlyHint，畸形名称 fail-safe）；Agent 审批通过后才在 `extensions/skills/mcpExecution.ts` 的 WeakMap 中按 runtime+具体工具名登记执行信号，`executeSkill` 的 MCP 分支无信号即拒绝，关闭直接 IPC/`custom_tools` 等绕过路径；UI“本会话允许”改为“本次运行允许”，设置页只读标签改为“按破坏性操作处理”；`auto` 仍作为显式免审批模式保留并在测试中固定。未新增 IPC/schema/retention 变更。
- 测试/eval：新增 `mcpApproval.spec.ts`、`manager.spec.ts`、`chatApproval.spec.ts` 3 个 spec，净增约 24 例；`agentEval` 从 8 扩为 12 固定场景（MCP 审批拒绝/超时/已有 grant/结果注入），并补风险×策略矩阵、执行层守卫、grant 归一化、子代理排除、连接禁用/失败审计与 120s 审批超时/取消结算。18 个相关 spec/230 例与结构 spec 通过；最终全量 **337 文件 / 2279 用例**通过。全量运行同时暴露并修复 `tests/mcp.spec.ts` afterEach 未等待 `clearMcpAuditLog()` 落盘导致的 ENOTEMPTY 清理竞态。
- 保留边界（未在本轮扩大范围）：真正的聊天会话级 grant、常驻 grant 配置指纹/改名清理、计划任务策略继承、已发出 MCP 调用的取消/中断、MCP description/schema 注入防护、审计与请求 ID 关联、邮件模板显式发送/草稿按钮的直接 MCP 调用（非模型工具调用）。详情与证据见 [MCP-02 实现报告](./engineering-baselines/mcp-security-hardening.md)。

#### LIFE-01 / LIFE-02 / LIFE-03：监听器、定时器和长会话

- LIFE-01 审计全 renderer 的订阅、DOM listener、定时器和路由缓存生命周期，记录创建点、owner、清理点和重复挂载测试。
- LIFE-02 修复有证据的未配对监听器/计时器，增加 repeated mount/unmount stress test；Clipboard 的现有清理实现作为正向样例。
- LIFE-03 检查 Chat 消息在 renderer 的驻留策略；优先复用现有消息分页，不删持久历史，不把 retention 和 UI page-size 混为一谈。

**验收**：目标页面反复挂载/卸载 50 次后 listener/timer 数量回到基线；长会话首批消息分页加载，搜索/定位/导出可访问完整历史；存储层 retention 仍按现有规则执行。

**LIFE-01 当前审计记录（2026-12-22）**

- 只做静态资源生命周期审计，未修改生产代码/测试/构建，未启动 Electron，未开始 LIFE-02；审计相关 9 个现有 spec 文件/42 例在审计中通过。完整统计与逐文件附录见 [LIFE-01 审计报告](./engineering-audits/renderer-lifecycle-audit.md)。
- 范围覆盖 609 个非 spec renderer 文件（含 spec 共 713）：preload 19 个监听器/23 个调用点（22 个已清理、1 个未）、60 个文件的 118 个 DOM listener 点（3 个无显式移除）、7 个 setInterval/48 个 setTimeout/9 个 rAF、9 个 observer（均 disconnect）、177 个 watcher、35 个工具 + 2 个宿主路由（全部动态加载），KeepAlive 仅 Chat/Terminal。
- 确认缺口：异步创建/关闭 race 可能遗留 Terminal PTY（GAP-01）；异步 `onMounted` 在卸载后注册监听器（Chat/Clipboard/Dashboard，GAP-02）；弹层 `nextTick` 后无取消的 window listener（3 个组件，GAP-03）；5 个拖拽 composable 卸载无清理（GAP-04）；5 个 debounce timer + 1 个 rAF 未清理（GAP-05）；Updates Store 未取消订阅（GAP-06）。现有测试没有 50 次重复 mount/unmount 压力用例。
- 后续：LIFE-02 应按报告 §6 的页面/组件矩阵补压力测试与配对清理，不回退 Clipboard/usePaneResize/useConfig 等正向清理样例；LIFE-03（Chat 长会话分页与驻留）仍未开始。上述缺口未在本轮修复。

**LIFE-02 当前实现记录（2026-12-22）**

- GAP-01～06 修复：Terminal 增加销毁/代际守卫，迟到 PTY 关闭；Clipboard/Dashboard/Chat/ChatView 异步路径在卸载后不写状态/不注册监听，Chat 仅激活时绑定文档事件；三个弹层用面板代际抵消卸载后的 `nextTick` 回调；5 个拖拽 composable 在卸载时结束拖拽并清理 document 监听、body 样式；SearchModal/database/chat 的 timer/rAF 在卸载时取消并冲洗挂起持久化；Updates Store 按 Pinia 实例保存并对取消订阅做 `onScopeDispose` 清理。
- 新增 7 个 spec/31 例：`tests/rendererLifecycleStress.spec.ts` 14 例（GAP-03 50 次开关、GAP-04 50 周期、GAP-05 debounce、GAP-06 50 次重新订阅），以及 `useTerminal`、`useClipboardHistory`、`useDashboardData`、`useChatView`、`useChatRail`、`useChatMessageList` 共 17 例；另有 `tests/helpers/lifecycleTracker.ts`。既有相关 16 spec/86 例定向通过；最终全量 **331 文件 / 2219 用例**、`test:e2e` 与正常构建通过。
- 残留：GAP-05 的 SearchModal/database 定时器为聚焦单周期，AppShell/FileExplorer/Redis/Settings 未补整页 50 次矩阵；压力测试是 jsdom 事件/时钟追踪而非真实 UI 内存曲线；LIFE-03 未开始。详见 [LIFE-02 整改报告](./engineering-baselines/lifecycle-02-remediation.md)。

**LIFE-03 当前实现记录（2026-12-22）**

- 审计确认原 `loadSessionMessages` 打开会话即循环拉全最多 200 页×200 条（100/1k/10k 条 = 1/5/50 次请求并驻留全量）；本轮改为打开/切换只取最新 60 条，顶部“加载更早消息”按 `beforeSeq` 每次补 60 条，`messagesLoaded` 仅表示完整历史；显式全量操作（发送/压缩/流恢复/导出/分叉/Recipe）用 `ensureSessionMessages` 以 200 条/页补齐到 `hasMore=false`，不再 200 页硬截断（40,001 条实测 201 页补齐），异常/游标不推进时不标记完整。
- 保存与生命周期守卫：部分加载的 session 在 `serializeSession` 删除 messages 及临时状态，只写元数据；卸载/切换用 disposed/generation 丢弃首批与向前补页的迟到结果；显式全量加载卸载后停止且不写状态/不提示。问题栏采用方案 (a)：只覆盖已加载消息，加载更早后自动扩展；搜索仍走服务端 FTS，导出/分叉等先补齐。
- 测试与验证：新增 `useChatSessions.spec.ts`（17 例）、`chatLongSessionFlow.spec.ts`（4 例），扩展 `MessageList.spec.ts`（+3）与 `useChatView.spec.ts`（+1），合计 25 例/2 文件；130 条游标补页、1k/40,001 条全量、部分保存不带 messages、卸载/切换丢弃、发送/导出/分叉完整性等断言通过；最终全量 **337 文件 / 2279 用例**通过。未运行真实 Electron 长会话 UI/堆曲线；导出/发送/压缩等显式全量后仍驻留全量、未做虚拟滚动/会话 LRU 是已记录残留。详见 [LIFE-03 实现报告](./engineering-baselines/chat-long-session-residency.md)。

**本轮合并验证（2026-12-22）**

- `npm run format:check`、`npm run lint:check`、`npm run typecheck`、`npm run check:structure`、`npm test`、`npm run check:docs` 与最终常规 `npx electron-vite build` 均通过；全量测试为 **316 文件 / 2158 用例**，`check:docs` 复跑全量测试并确认计数一致；最终正常构建不保留测量用 `.vite/manifest.json`。
- 本轮三项测量脚本均完成：`bench:ipc` 改前/改后各 3 轮，`bench:bundle` 静态 manifest + 13 条真实路由导航，`bench:startup` 20 次 visible 冷启动（依赖顺序/完整性校验 20/20）。临时 XDG/目录和测量文件已清理；未提交 git。

**本轮合并验证（BUNDLE-02/03、MOTION-02、START-02、LIFE-02；2026-12-22）**

- `npm run format:check`、`npm run lint:check`、`npm run typecheck`、`npm run check:structure`、`npm test`、`npm run check:docs`、`npm run test:e2e` 与最终常规 `npx electron-vite build` 均通过；全量测试 **331 文件 / 2219 用例**（较上轮 +15 文件 / +61 用例）。最终正常构建不保留 `out/renderer/.vite/manifest.json`。
- 本轮测量：`bench:bundle` 使用 manifest 测量构建并完成 13 条真实路由导航；`bench:startup` 20 次 visible（20/20 完整性/顺序校验）+ 5 次 hidden 冒烟；`bench:ipc` 无相关改动本轮未重跑。全量测试、工作区临时 XDG/输出已清理后提交交付；未新增/重命名 IPC channel/event。
- 第三方/平台边界：Office chunk 通过 Node 构建产物执行验证，未做安装包跨平台验证；reduced-motion 未做真实系统开关的逐页人工验收；START-02 仅 Linux X11 实测；LIFE-02 压力测试在 jsdom 下覆盖，未做真实窗口 50 次内存曲线。上述边界均在对应报告注明。

**本轮合并验证（DX-01、MCP-01/02、LIFE-03；2026-12-22）**

- 本轮新增/修改后的全量测试 **337 文件 / 2279 用例**通过（较上轮 +6 文件 / +60 用例）；新增/扩展的 MCP、Chat 分页、脚手架、审计与 i18n 守卫均通过。`npm run format:check`、`npm run lint:check`、`npm run typecheck`、`npm run check:structure`、`npm test`、`npm run check:docs`、`npm run test:e2e` 与最终常规 `npx electron-vite build` 均通过；`bin/ntb-module-init.mjs` 另经 Prettier 与 `node --check`；最终 `out/renderer/.vite/manifest.json` 不存在。
- 本轮未重新采集性能基准（无 START/BUNDLE/IPC 代码改动；仅新增脚手架、MCP 安全策略与 Chat 分页）；未启动真实 MCP 服务/外部网络，e2e 使用隔离 XDG；全量测试沿用仓库既有 `tests/mcp.spec.ts` 对 `.tmp-mcp-test` 的使用并修复其 afterEach 清理竞态，临时目录/输出不提交 git。未 commit。
- 残余决策/边界：MCP 远程描述注入、常驻 grant 作用域、后台任务策略、调用取消与审计关联；Chat 问题栏只覆盖已加载历史、显式全量操作后驻留与缺少虚拟滚动；DX 生成页面与 MCP 文案/Chat 按钮未做逐项 Electron 视觉验收（e2e 仅覆盖路由/设置/插件与业务流）；以上均在各报告和规则中标注。

## 4. 建议 Sprint 顺序

估算按两名工程师并行，实际启动前需 code owner 核实。

| Sprint               | 主任务                                                       | 可并行任务                            | Gate                                                     |
| -------------------- | ------------------------------------------------------------ | ------------------------------------- | -------------------------------------------------------- |
| S0：证据与基线       | DEP-01、LIST-01、IPC-PERF-01、BUNDLE-01、START-01、MOTION-01 | IPC-01、SET-01、MCP-01 清查           | 只产出基线和发现；依赖错分先确定再改；列表先压测再选实现 |
| S1：E-P0 修复        | DEP-02/03、LIST-02、LIST-03                                  | MOTION-02、BUNDLE-02 的低风险局部加载 | 干净 staging 打包启动；10k 合成列表交互验收              |
| S2：结构优化         | IPC-02、SET-02、MOTION-02                                    | BUNDLE-02/03、DX-01 设计              | 兼容 API 保持；设置自动保存行为不变；chunk report 有对比 |
| S3：有证据的性能优化 | IPC-PERF-02、START-02、LIFE-01/02                            | MCP-02、LIFE-03                       | 同基线对比，不接受无测量的“优化完成”                     |
| S4：安全和维护固化   | MCP-02、LIFE-03、文档/CI 门禁补全                            | 小型回归修复                          | eval/security matrix 与 lifecycle stress 进入持续集成    |

S0 是测量阶段，不应把所有任务同时标成实施中；如果 E-P0-1 没发现错分，则 DEP-02 改为只补守卫并关闭“移动依赖”代码任务。

## 5. 开工前模板与 Done Definition

每张任务卡在进入 `In Progress` 前必须填写：

```text
Task ID:
Owner / Reviewer:
用户或工程问题证据:
当前基线（命令、数据集、机器/环境）:
改动边界 / 不做项:
依赖和兼容风险:
验收步骤与测试:
回滚步骤:
预计工作量 / 置信度:
```

全局 DoD：

- acceptance criteria 可复现；未知指标按基线说明，不伪造结果；
- IPC/renderer 权限与既有安全边界不变或经过专门评审；
- `typecheck`、`lint:check`、`format:check`、相关测试和 build 通过；UI 变更使用隔离实例；
- 变更不触碰用户运行中的数据库容器或开发实例；
- 任务表状态、实际 code owner 和最终结果同步更新；没有实现的项继续留在 backlog，不写成已完成。

## 6. 与工程演进路线图的关系

- 战略/问题/现状审查：[工程演进路线图](./engineering-evolution.md)
- 本文件负责把其中的 E-P0/E-P1/E-P2 转为依赖、验收和 Sprint 顺序。
- 产品用户研究 P0 是单独 Gate；本技术计划提供的是工程输入，不替代真实用户验证。
