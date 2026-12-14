# NToolBox 工程演进路线图（技术专项）

> 状态：讨论稿 v0.18　｜　日期：2026-12-22　｜　来源：产品负责人提供的 P0/P1/P2 工程演进清单　｜　进展：E-P0-1 已完成；LIST-01 基线完成；LIST-03 FileExplorer 虚拟滚动已实施（主进程读取优化待独立评审）；LIST-02 已按产品指示取消 300 条上限并重新实施（可配置保留条数、>300 加载、120 条渲染窗口与显式全选范围，1k/10k 复测）；IPC-01 域归属审计与 IPC-02 契约域拆分完成；IPC-PERF-01 已建立隔离主进程 IPC 负载/频率基线；IPC-PERF-02 已优化经复测确认的 Top 1–2 IPC 热点并完成改前/改后对照；SET-01 设置状态耦合与保存时序审结；SET-02 已拆分设置生命周期/保存协议边界并补齐根工厂/深链/自动保存守卫（保存行为不变）；SET-03 已统一服务商/模型持久化写协议并修复快照丢写（行为修正经确认）；SET-04 已补齐同步/导入/托管配置等待守卫并修复配置导出与立即同步的冲刷；SET-05 已让根工厂按字段/字段组三向合并外部配置（本地未保存优先，卡片/图床显式草稿不自动覆盖）；SET-06 已补齐设置收尾、macOS 原生关闭握手与 configChanged 合并细化；SET-07 已补齐应用退出握手、差量并发写入保护与数组元素级合并；SET-08 已补齐 provider/聊天模型显式写入基线与主进程数组竞态保护；BUNDLE-01 已建立 renderer chunk/路由懒加载基线；BUNDLE-02/03 已实现重依赖按需加载与 Office Skill 懒加载；START-01 已建立初始化依赖 DAG 与 20 次冷启动基线；START-02 已移除无依据固定等待并完成冷启动优化（目标已确认）；MOTION-01 与 LIFE-01 已完成审计，MOTION-02 与 LIFE-02 已完成整改；DX-01、MCP-01/02、LIFE-03 已完成；全部执行任务已实现或有明确残余记录
>
> 可执行任务拆分：见 [工程演进执行任务清单](./engineering-execution-plan.md)。

## 1. 定位与优先级约定

本文把提供的工程事项拆成可评审的工程路线、验收口径、依赖和当前代码现状。它是产品演进的**平台质量专项**，与用户研究 P0 是两个不同的优先级体系：

- **产品 P0**：验证目标用户和高频工作流；当前外部用户验证仍待执行。
- **工程 E-P0**：阻止干净环境构建/发布或导致大量数据下显著不可用的问题。
- **工程 E-P1**：模块维护成本、IPC 和 bundle/交互性能优化。
- **工程 E-P2**：启动、脚手架、安全评测和长期生命周期治理。

这里的“P0”不是现状已经证实的缺陷等级。凡未经过运行剖析、打包验证或用户数据验证的事项均标注为待核查；不因 backlog 标签直接大规模重构。

## 2. 当前状态的桌面核查

| 事项                    | 当前可确认的状态                                                                                                                                                                                                                        | 结论                                                                                                                                                               |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 运行时依赖分类          | `package.json` 把 `docx`、`exceljs`、`pptxgenjs`、`node-pty` 等主进程外部模块放在 `dependencies`；renderer 使用的 `vue`、`marked`、`mathjax-full`、`highlight.js` 等多由 Vite 打入 renderer bundle，放在 `devDependencies` 不必然错误。 | 用户提出的问题应先做“运行时外部模块 vs 构建期打包模块”依赖图审计，再确认需要移动的包；不要仅凭源码 import 就把所有 renderer 包移到生产依赖。                       |
| Clipboard 长列表        | LIST-02 已实施：取消 300 条配置上限（默认 120、最小 50、任意安全整数）；配置/校验/加载/裁剪 >300 可用；页面初始只渲染 120 条并提供“显示更多”，搜索/筛选/全选覆盖完整历史，批量栏显式说明全选范围。隔离复测 10k 条：历史 IPC p95 47.9ms、预热挂载 p95 207.7ms、搜索 p95 29.6ms、全选 10k 条 79.7ms，DOM 4,274 节点（120 项），GC 后堆 20.4MB。 | 达到“DOM 不随总历史线性增长、首屏优先呈现”的目标；主进程 IPC 仍返回全量、批量操作仍按 id 逐条调用、无虚拟滚动/自动加载，>10k 与真实数据未测，详见 [LIST-02 报告](./engineering-baselines/clipboard-long-list.md)。 |
| File Explorer 长列表    | FileExplorer 使用 `displayedItems` 全量渲染当前目录；目录 API 读取整个目录，搜索最多显示 500 项。                                                                                                                                       | 大目录存在 DOM/数据量增长风险；分页/虚拟化需保持排序、选择、拖拽、右键菜单与搜索语义。                                                                             |
| IPC 契约拆分            | `shared/ipc.ts` 约 815 行，是 IPC 通道和桥接生成的单一事实来源。                                                                                                                                                                        | 可以按域拆内部子契约，但必须保留聚合入口和生成约定；不能引入多份互不一致的 IPC source-of-truth。                                                                   |
| 设置状态拆分            | `settingsState.ts` 约 944 行，已拆出 provider、appearance、autosave、preferences、sync、actions、navigation 等域工厂；部分 state 文件仍较大。                                                                                           | 这是“继续拆分/减轻根编排器”，不是从零开始拆巨型 composable。先定边界、保持返回 API 和自动保存顺序。                                                                |
| 重复深拷贝 / IPC 大对象 | 仓库中可见少数 `JSON.parse(JSON.stringify(...))`，如 chat session 保存/分叉和 settings model map；不能据此推断所有 IPC 都在全量 JSON 深拷贝。                                                                                           | 先 profile 调用频率、数据大小和耗时，再做批量、增量、分页或流式传输；针对 IPC 类型选择机制，不“一刀切改成 stream”。                                                |
| 重型依赖按需加载        | BUNDLE-02/03 已完成：`marked`/`DOMPurify`/highlight/MathJax 从 renderer 静态闭包移出并在首次实际渲染/高亮/公式转换时动态加载；`docx`/`exceljs`/`pptxgenjs` 原先会被 registry 静态 import 到 main 入口，现改为首次 Office 调用才加载的 handler chunk。 | BUNDLE-01 已确认 37/37 路由懒加载并建立 entry/页面/依赖基线；BUNDLE-02/03 完成后 37 个页面 chunk 合计 7,082.9→4,630.0KiB，Office 三库不再进入启动 require 链；保留 CodeMirror 等非本轮静态依赖。 |
| 动效与 reduced-motion   | 全局 tokens、全局 mixin 和多个页面/组件已有 `prefers-reduced-motion` 规则；MOTION-01 清点 359 条声明、9 条无效复合 token、未覆盖 spinner 及 JS 平滑滚动缺口。MOTION-02 已实现：transition 不再使用 `all`、9 条无效声明修正、补全 spinner reduced 规则并处理 JS 滚动/第三方样式，保留功能性长动画和布局例外。 | 先盘点再统一治理；MOTION-02 整改后 359 条声明全部有效，21 条 >250ms 均为有 reduced 静态兜底的功能 animation（含搜索高亮产品例外）。详细清单与未做人工 reduced 验收见报告。 |
| 启动初始化              | START-01 已建立依赖 DAG 和 20 次可见冷启动基线：可见完成 p50 2722.67ms、主窗口显示 2611.16ms；START-02 已移除 1.5s splash/60ms 固定等待并并行 retention/clipboard/后台服务，20 次 visible 最终可见完成 p50 1350.97ms/p95 1379.22ms、目标已确认通过。环境含预热 profile，非首次安装。 | 只并行无依赖工作，storage→config/crypto→依赖服务顺序保持 20/20；splash 在最终样本中未显示（不再挡住主窗口），Linux X11 实测。未有空白页像素级断言，其它平台待验收。 |
| 脚手架与 MCP eval       | DX-01 已新增独立 `ntb-module`/`scaffold:module`（生成最小非 core ToolModule，人工注册、路径与覆盖守卫、11 例测试）；MCP-01 已完成风险×授权审计；MCP-02 已将全部 MCP 按 destructive、执行层要求 Agent 审批信号、纠正本次运行文案，并将 eval 扩为 12 场景与 24 例净增测试。 | toolModule 样板的静态/契约验证已完成，生成页面未做 Electron E2E；MCP 残余（会话级 grant、描述注入、取消/审计关联等）已在报告中明列，不宣称全部安全风险关闭。 |
| 监听器/定时器与长会话   | LIFE-02 已修复 GAP-01～06 并补 7 spec/31 例；LIFE-03 已测出 renderer 原先全量拉取/驻留，改为首批 60 条、向前按游标补页、显式全量操作 200 条/页补齐；部分加载不保存 messages，卸载/切换代际守卫；新增 2 spec/25 例（含 1k/40,001 条、保存与发送/导出/分叉完整历史）。 | 高频挂载清理与首批分页已实现；问题栏仅覆盖已加载历史、显式全量操作后仍驻留、缺少虚拟滚动/会话 LRU 为已知残留；真实 Electron 长会话堆曲线未测。 |

## 3. 分阶段工程路线

### E-P0：发布正确性与大列表可用性

#### E-P0-1 生产/开发依赖边界审计

**目标**：干净构建和打包运行不缺外部运行模块，同时避免把已被 Vite 内联的 renderer 依赖无意义地搬入生产依赖。

**实施步骤**

1. 枚举 main/preload/skill handler 的 bare imports，并与 `electron.vite.config.ts` 的 `external` 列表对照。
2. 区分三类：Node/Electron 外部运行依赖、构建时打入产物的模块、仅用于 lint/test/build 的依赖。
3. 校验每个 external runtime package 位于 `dependencies` 且被 packaged app 收集；对 renderer 依赖以实际 chunk 是否内联为准。
4. 加入自动检查：新 external 项若没有 production dependency 对应项则失败；例外需注释说明。

**验收标准**

- 依赖分类表覆盖所有 `external` 项和所有 main/preload/skill 运行时 imports；不再用目录名或 import 位置猜测。
- 干净 CI 环境完成 `npm ci`、`electron-vite build`、打包 staging 的启动冒烟；没有 `MODULE_NOT_FOUND`。
- 生产依赖安装/打包测试不要求在用户机器安装开发工具链。

> 需要先验证用户所说“运行时依赖误列 devDependencies”具体指哪些包；当前桌面核查没有证明已存在漏项。

#### E-P0-2 Clipboard / File Explorer 长列表

**目标**：高数据量时搜索、滚动、选择和打开条目仍可用。

**建议先测后选**

- Clipboard：原 300 条配置上限已于 2026-12-22 按产品要求取消，重新打开 LIST-02。保留条数可配置（默认 120、最小 50、无固定上限），页面以 120 条分段渲染窗口限制 DOM，并提供“显示更多”；搜索/筛选/全选覆盖完整历史。主进程全量 IPC、批量按 id 调用和 >10k 数据留作后续评审。
- File Explorer 对单目录大列表采用虚拟滚动；递归搜索保留服务端/主进程的结果上限与截断提示。不要一次读取并渲染无界递归目录。
- 选择实现前，File Explorer 对 1k/10k/50k 合成目录项分别测首次呈现、筛选、滚动和内存；真实数据规模不足时保持功能简单。

**建议验收口径（首轮压测后可修订）**

- File Explorer 10,000 条合成目录项时，首次可见内容快速显示；DOM 行数与视口大小近似有界，不随总条目线性增长。
- 搜索/筛选、排序、置顶、多选、复制、图片预览、目录/文件混排及键盘操作结果与旧行为一致。
- 同一参考机器上记录 p50/p95；目标先设 p95 交互反馈 ≤200ms，若浏览器/文件 API 本身无法达到，单独记录耗时分解并优化瓶颈。
- 图片缩略图/文件内容仍按需读取；滚动虚拟化不得触发全量打开文件。

**LIST-01 实测更新（2026-12-17）**

- Clipboard 300 条上限：历史读取 p95 7.9ms、预热挂载 p95 164.7ms、搜索 p95 9.8ms、全选约 30.2ms，均在暂定目标内；LIST-02 关闭，不实施虚拟化/分页。（该 300 条上限随后被取消，LIST-02 已重新打开并实施，见下方 LIST-02 结果。）
- File Explorer：1k/10k/50k 目录项的预热挂载 p95 分别为 412.5ms、1,773.6ms、8,212.6ms，DOM 节点分别为 9,558、90,558、450,558。主进程读取 IPC 在 10k/50k 约占挂载 p50 的 16%/17%，主要成本是 renderer DOM 与堆内存；50k 读取 IPC 自身仍有 p50 1.36s、响应 9.74MB。建议 LIST-03 以**虚拟滚动/窗口化列表**为首选，主进程分页/增量读取作为虚拟滚动后的独立评估。
- 原“p95 交互反馈 ≤200ms”在 File Explorer 大目录挂载下不成立（1k 目录预热挂载 p95 已为 412.5ms，包含路由过渡和页面初始化开销）。LIST-03 开始前需由产品与工程修订 10k/50k 的支持范围与目标，或把 ≤200ms 保留给普通交互。完整数据、限制与复现方式见 [LIST-01 基线报告](./engineering-baselines/list-baseline.md)。

**LIST-02 实施结果（2026-12-22）**

- 取消 Clipboard 300 条上限：保留条数仍由设置控制，默认 120、最小 50，任意安全整数均可配置；配置校验、同步、旧 JSON 导入、SQLite 加载/裁剪均按新范围执行（仓储省略 limit 的默认分页仍为 300）。设置页改为无 max 的数字输入并提示常用值，非法/清空草稿不保存、失焦恢复已保存值。
- 页面初始只渲染 120 条（与默认保留条数一致），列表底部“显示更多（剩余 N 条）”每次追加 120 条；搜索/筛选/计数覆盖完整历史，搜索词或筛选变化时窗口重置，状态刷新保留已扩展窗口；全选仍作用于当前筛选结果全部条目（包含未显示项），批量栏可见地标明范围。选中集合成员判断改为 Set，避免长历史下 O(N²)。
- 隔离复测 300/1,000/10,000 条（`--force-timer-shim`，本机一次运行）：初始渲染条目均为 120，DOM 总计约 4.27k 节点，不随历史总量线性增长；10k 条时历史 IPC p95 47.9ms（1.86MB 响应）、预热挂载 p95 207.7ms、搜索 p95 29.6ms、全选 10k 条 79.7ms、GC 后 JS 堆 20.4MB。10k 初始挂载 248.2ms，首次/预热挂载接近 200ms 暂定口径；全部数值、限制与复现见 [LIST-02 报告](./engineering-baselines/clipboard-long-list.md)。
- 残余：`clipboardHistory` 与变更事件仍传输完整历史（renderer 内存随总量增长）；批量置顶/删除仍逐个 id 调用 IPC；窗口为手动显示更多而非虚拟滚动/自动加载；未测 >10k、图片历史或真实用户数据。隔离真实 UI 验证见报告中记录。

**LIST-03 实施结果（2026-12-18）**

- 普通目录浏览超过 200 项时，FileExplorer 的 list/grid 改为虚拟窗口渲染；搜索模式（主进程上限 500 条）保留原有全量渲染。1k/10k/50k 列表的预热挂载 p95 分别从 412.5/1,773.6/8,212.6ms 降至 114.1/367.5/1,537.4ms，DOM 节点分别从 9,558/90,558/450,558 降至 884/884/883，GC 后堆从 11.0/251.6/749.1MB 降至 5.9/10.8/78.2MB。
- 虚拟化后 10k/50k 的剩余挂载时间已主要由主进程 `readDirectory` 解释：50k 读取仍约 1.39s p50、9.72MB 响应。若继续追求 10k/50k 的毫秒级首屏，需要独立设计主进程分批/增量读取，不应在 renderer 侧继续叠加优化。完整结果、验证和限制见 [LIST-03 实施报告](./engineering-baselines/file-explorer-virtualization.md)。

### E-P1：维护性、通信与交互体验

#### E-P1-1 IPC 与设置状态分域

- IPC 契约（IPC-02 已完成）：`shared/ipc.ts` 只保留兼容 barrel；契约定义按 owner 域位于 `shared/ipc/{host,module}/<domain>.ts`，跨域事件在 `common.ts`，顺序兼容清单在 `compatOrder.ts`。四个既有聚合导出、运行时 preload/renderer bridge、handler registration 和测试接口保持兼容，renderer 与 main 不允许各自维护 channel 字符串副本。
- `settingsState.ts` 已有域工厂：SET-01 已完成根工厂依赖与保存时序审计（见 [SET-01 报告](./architecture/settings-state-coupling.md)）；SET-02 已抽取 `state/lifecycle.ts` 承担生命周期/保存协议编排，根工厂通过稳定 `flush`/`getKind` 端口接线，330 个返回 key 与保存行为不变；SET-03 已把服务商卡片保存/移除、聊天默认模型选择与 model kind 自动保存收敛到 `state/modelPersistence.ts` 的统一写协议，并修复聊天模型选择后的快照丢写；SET-04 已补齐同步/托管配置/配置导入导出的等待守卫并修复 `refreshManagedProfile`/`exportSettingsConfig` 的冲刷；SET-05 已让设置根工厂监听 `configChanged` 并按字段做本地未保存优先的三向合并（仅自动保存字段，显式草稿保持）；SET-06 已修复 `settingsContentRef` 模板绑定（返回 key 330→331）、`settingsTab` query 回写与 `ai.retry` 初始读取，补齐 macOS 原生关闭握手，并把合并拆到对象子字段、在自动保存构建载荷前等待在途外部合并；SET-07 已补齐应用退出握手、按基线差量写入保护与数组元素级合并。后续继续拆域前，先评审系统级退出/强制终止和其它剩余工程项，不以行数本身作为唯一目标。
- 对每次迁移保留返回对象 keys/order、深链、autosave flush、设置卡片显式保存语义和 configChanged 监听契约；任何返回 key 变更需同轮更新 fixture 与报告。

**IPC-01 审结（2026-12-18）**：当前契约有 352 个方法通道、18 个事件通道、13 个 host owner（133 个通道）与 20 个工具模块 owner（219 个通道）。仓库没有独立 build-time IPC codegen；preload 和 renderer 门面在运行时遍历 `IPC_METHODS` / `IPC_LISTENERS`，renderer 另维护一个 370 项的显式导出清单。`shared/ipc.ts` 的四个导出都是兼容聚合出口，IPC-02 拆分必须保留；该清单完整性当时无自动守卫，已由 IPC-02 补齐 renderer/preload 一致性测试。完整映射、消费边界与拆分建议见 [IPC-01 报告](./architecture/ipc-domain-map.md)。

**IPC-02 实施结果（2026-12-18）**：契约已按 IPC-01 的 33 个 owner 域拆分（13 host + 20 工具模块），拆到 `shared/ipc/host/*` 与 `shared/ipc/module/*`，`navigateTo` 等跨域事件在 `common.ts`；`core.ts` 提供共享片段类型与聚合器，`compatOrder.ts` 保持旧顺序，`domains.ts` 注册全部域，`shared/ipc.ts` 保留四个聚合导出。352 个方法通道与 18 个事件/监听器的名称、channel、fallback、聚合顺序未变；main handler 注册与返回结构未改。新增/扩展守卫覆盖域聚合、顺序、冻结、域依赖、preload 键与调用通道、renderer 导出清单；完整验证见[执行任务清单](./engineering-execution-plan.md)的 IPC-02 当前实现记录。

**SET-01 审结（2026-12-18）**：`settingsState.ts` 仍是 7 个域工厂加 944 行根编排，返回 330 个 key；`autoSaveState` 接收 106 个依赖、`loadSettingsConfig` 解构 119 个依赖。审计确认自动保存使用 7 个 kind、400ms 防抖、ready 门控和晚绑定 flush；切 tab/query/`settingsTab` 以静默且不 await 的方式冲刷，关闭、返回应用、配置导入/同步等多数 `await flush(true)`。已记录 macOS 原生关闭、立即同步托管配置、配置导出和卡片保存的等待/冲刷缺口，并指出设置根工厂不监听 `configChanged`、卡片显式保存与自动保存队列分裂、创建顺序晚绑定回边、以及根工厂/自动保存/深链缺少自动化测试。SET-01 未改运行时代码；完整时序、风险与 SET-02 建议见 [SET-01 报告](./architecture/settings-state-coupling.md)。

**SET-02 实现结果（2026-12-18）**：按 SET-01 的首刀建议，新增 `state/lifecycle.ts` 作为生命周期/保存协议边界，根工厂不再自己注册 `onMounted`/`onUnmounted`、创建 `autoSaveIo` 或写晚绑定 flush 闭包；sync/navigation/actions 接入稳定端口，autoSave 共享同一个 `io`。`createSettingsState()` 继续返回 330 个 key 且顺序不变，7 个 kind 的 payload/校验/force/防抖/ready 与切 tab/关闭/卸载冲刷语义未改。补齐 5 个 spec / 26 个用例（根工厂 key/顺序与端口接线、生命周期、深链、自动保存语义及真实状态集成）；全量 302 文件 / 2074 用例通过。既有缺口未修复，完整验证见[执行任务清单](./engineering-execution-plan.md)的 SET-02 当前实现记录。

**SET-03 实现结果（2026-12-18）**：经用户确认采用“统一全部写协议”的行为修正。新增 `state/modelPersistence.ts` 作为 provider/model 写入的统一入口：显式卡片保存/移除与聊天默认模型选择先冲刷当前挂起的自动保存，再排入同一自动保存队列；聊天模型选择不再用 `rememberAutoSaveState('model')` 将未落盘字段记为已保存。330 个返回 key/顺序、卡片显式保存交互与主进程 `saveChain` 合并不变；新增 2 个 spec 文件（11 用例）并扩展集成测试 4 例，全量 304 文件 / 2089 用例通过。完整验证见[执行任务清单](./engineering-execution-plan.md)的 SET-03 当前实现记录。

**SET-04 实现结果（2026-12-18）**：补齐同步预览/确认、托管配置应用/清除/立即同步、配置导入/导出的保存时序守卫；`refreshManagedProfile` 在刷新前新增 `await flush(true)`，`exportSettingsConfig` 在导出前新增 `await flushAutoSave(true)`。保留 330 个返回 key/顺序、业务 busy 门控、Toast、`reloadConfig` 与定时整页重载；确认同步仍不在确认时重复 flush。新增 2 个 spec 文件（8 用例），全量 306 文件 / 2097 用例通过。完整验证见[执行任务清单](./engineering-execution-plan.md)的 SET-04 当前实现记录。

**SET-05 实现结果（2026-12-21）**：经用户确认采用“本地未保存优先”的字段/字段组级合并策略。设置根工厂订阅 `configChanged`，读取最新配置后对 7 个自动保存 kind 做三向合并：本地未保存字段优先，外部改动刷新未编辑字段，冲突保留本地并由下一次自动保存覆盖同字段；仅自动保存字段进入合并，服务商卡片、图床等显式草稿不自动刷新；合并不写回配置，未就绪或 section 不完整的配置跳过。新增 2 个 spec 文件（11 用例）并扩展 `useAutoSaveConfig.spec.ts` 1 例，全量 308 文件 / 2109 用例通过。完整验证见[执行任务清单](./engineering-execution-plan.md)的 SET-05 当前实现记录。

**SET-06 实现结果（2026-12-22）**：`settingsContentRef` 经根工厂返回并由设置页 setup 解构（根工厂返回 key 330→331），`settingsTab` 切页回写规范 query，`ai.retry` 初始读取兼容公开配置的 `baseDelayMs`；macOS 设置窗口原生关闭通过新增 `settingsCloseRequested` 事件请求渲染层先冲刷自动保存，再经 `windowClose` 关闭，非 macOS、应用退出与已显式冲刷的关闭路径不重复握手（契约事件/监听器 18→19，方法通道仍 352）；SET-05 的合并映射把 `notifications`、`shortcuts`、`audit.rules`、`editor`、`scenario_models`、`local` 拆到子字段，并在自动保存构建 payload 前等待在途外部合并。新增 3 个 spec 文件（8 用例）并扩展 3 个既有 spec（5 用例），全量 311 文件 / 2122 用例通过。完整验证见[执行任务清单](./engineering-execution-plan.md)的 SET-06 当前实现记录。

**SET-07 实现结果（2026-12-22）**：应用退出现在在 `before-quit` 中经 `settingsQuitCoordinator` 等待设置窗口冲刷（跨平台 `requestClose`，3s 兜底）并关闭后再恢复 `app.quit()`，清理只执行一次。自动保存通过 `patchConfig(payload, base)` 由主进程计算叶子差量；`useAutoSaveConfig` 在保存期间若基线被外部合并推进则不回写旧快照。`fallbackModels`、工具 allow/block/grant 列表、SQL `databases` 与 `script_types` 按值/`name` 做元素级合并，同元素本地优先、保留本地顺序、追加外部新增，非法/超限回退本地整数组。新增 2 个 spec 文件（7 用例）并扩展 6 个既有 spec（10 用例），全量 313 文件 / 2139 用例通过。完整验证见[执行任务清单](./engineering-execution-plan.md)的 SET-07 当前实现记录。

**SET-08 实现结果（2026-12-22）**：服务商卡片保存/移除与聊天模型选择这类宽对象显式写入开始携带 last-saved 基线：模型 kind 提供已保存 provider/模型快照，provider 卡片记录 keys/base_urls/models/fallback/custom providers 基线，在 `modelPersistence` 冲刷后计算差量并提交。主进程 `patchConfig(partial, base)` 在 `saveChain` 真正执行时基于最新配置构造差量，数组按共享规则对 base/local/current 做元素级合并（含 `ai.custom_providers`，按 id 且上限 20），覆盖 renderer 尚未收到的外部数组改动。共享 `src/shared/configArrayMerge.ts` 统一自动保存条目与主进程的数组标识/上限；其它窄字段显式写入、托管配置与导入导出维持原覆盖语义。扩展 4 个既有 spec（+6 用例）并同步集成断言，与 IPC-PERF-01 合并全量 314 文件 / 2150 用例通过。完整验证见执行任务清单的 SET-08 当前实现记录。

**IPC-PERF-02 实现结果（2026-12-22）**：按 IPC-PERF-01 口径重复 3 轮，确认 Top 2 为 `get-ai-providers` 与 `search-directory` 后才优化。前者按配置对象身份（WeakMap）+ provider 环境变量存在性签名缓存目录，并返回 `structuredClone`；后者对每个目录中的匹配条目做滑动 8 项 `stat` 预取，保持顺序、去重、500 上限、截断和错误隔离。改前/改后各 3 轮中位 total 分别为 107.397→11.387ms（−89.4%）与 62.141→27.882ms（−55.1%），p95 分别 2.785→0.160ms 与 1.718→0.830ms；进程 RSS/heap 与 CPU 快照一并记录。未改 IPC 契约、sender 校验、错误语义或增加取消/流式协议。新增 `files.spec.ts` 4 例、`aiProviders.spec.ts` +2 例并同步指标测试，全量 316 文件 / 2158 用例通过。边界：`read-directory` 未优化并成为下一个热点；缓存依赖配置对象被替换的现有约定；测试/数字见 [IPC-PERF-02 报告](./engineering-baselines/ipc-perf-02.md)。

**BUNDLE-01 实现结果（2026-12-22）**：为 renderer 增加仅测量时启用的 manifest 输出与 `npm run bench:bundle`。静态 manifest 确认 37/37 个 view 为 dynamic entry、entry 静态闭包 0 页面、entry JS 1,251,004B；37 个页面 chunk 合计 7,082.9KiB，记录各页静态依赖与主要依赖 chunk。隔离 hidden Electron 真实导航 13 条路由：初始 2 个 JS/1 个页面 chunk，完成后 13/37 页面 chunk 均按目标加载；`/chat`、`/database` 各新增 12 个 JS 资源。`markdown`、`yaml-editor` 等页面静态依赖显著，供 BUNDLE-02 继续验证；BUNDLE-02/03 未实施。完整数字和方法见 [BUNDLE-01 基线报告](./engineering-baselines/bundle-routes-baseline.md)。

**START-01 实现结果（2026-12-22）**：新增 opt-in 主进程 trace、始终开启的轻量 renderer mark/属性与 `npm run bench:startup`；完成静态依赖 DAG 和 20 次 visible 冷启动。20/20 必需事件齐全且 storage→config→依赖服务顺序校验通过。renderer 就绪代理 p50 1504.90ms / p95 1530.85ms；主窗口显示 2611.16 / 2643.56ms；窗口 reveal 完成（可见口径首屏可交互）2722.67 / 2768.64ms；`app:when-ready:done` 1026.70 / 1047.47ms。固定 1.5s reveal/splash 等待是可见时间主因；profile 预热、OS 文件缓存未清空，非首次安装口径。新增 `startupTrace.spec.ts` 2 例，全量 316 文件 / 2158 用例通过；START-02 优化和目标值仍待评审。详见 [冷启动基线](./engineering-baselines/startup-cold-start-baseline.md) 与 [依赖 DAG](./engineering-baselines/startup-initialization-dag.md)。

**MOTION-01 / LIFE-01 审计结果（2026-12-22）**：MOTION-01 静态扫描 297 个文件、350 条有效声明，确认 304 条 transition 无 >250ms、22 条 >250ms 全部为 animation，9 条无效复合 token，reduced-motion 仍未覆盖部分 spinner/动画和 JS 平滑滚动/第三方样式；LIFE-01 覆盖 609 个非 spec renderer 文件，确认异步挂载/竞态、拖拽与 debounce/rAF 清理、Updates Store 未取消等 GAP-01～06，现有测试无 50 次重复挂载压力用例。两项均未改生产代码、未启动 Electron、未开始整改；完整清单分别见 [MOTION-01 审计](./engineering-audits/motion-transition-audit.md) 与 [LIFE-01 审计](./engineering-audits/renderer-lifecycle-audit.md)。

**验收**：`ipcContract`、`ipcRegistration`、设置状态单测、深链/自动保存集成测试通过；运行时桥接暴露的方法/监听器 key 与行为无差异；`shared/ipc.ts` 四个聚合出口与 fallback 不变；renderer 显式导出清单完整；无行为变更时可分批回滚。IPC 部分已由 IPC-02 满足；设置状态部分已由 SET-02 补齐根工厂 330 key/顺序、生命周期、深链与自动保存的单测/集成测试，由 SET-03 补齐服务商卡片显式保存/移除/还原、聊天模型持久化守卫及统一写协议，由 SET-04 补齐同步/托管配置/配置导入导出的保存时序与等待修复，由 SET-05 补齐 `configChanged` 本地监听与外部配置字段合并，由 SET-06 补齐模板 ref/query/retry 收尾、macOS 原生关闭握手与对象子字段合并，由 SET-07 补齐应用退出握手、主进程按基线差量写入保护与数组元素级合并，并由 SET-08 补齐 provider/聊天模型显式写入基线与主进程数组竞态合并。SET-06 之后返回 key 为 331（新增 `settingsContentRef`）；方法通道保持 352、事件/监听器保持 19。系统级强制终止/注销关机、显式写入中其它窄字段面板/全量操作并发、与 main handler 执行后到达的外部写入竞态、以及真实多平台退出交互等边界仍待后续处理。

#### E-P1-2 IPC 批量化与大对象传输

- 先添加轻量诊断：按 channel 记录耗时、序列化/传输字节数、调用频率（不记录负载内容）。
- 按规模选择：多条小对象 → batch；可排序长数据 → cursor/page；大二进制/文本 → 文件引用或可取消的分块/MessagePort；小配置 → 保持普通 IPC。
- 消除已定位热点上的重复 `JSON.stringify/parse` 深拷贝；不可为一般对象无条件替换为 `structuredClone` 或 stream。
- 大对象传输仍校验 sender、大小、目标路径和生命周期；支持取消、部分失败、背压与资源清理。

**验收**：用代表性 100KB/1MB/10MB 负载以及真实热点调用建立基线；对被改造 channel 报告 p95 latency、主/渲染内存和 CPU 的变化，确保无数据损坏、跨会话串数据或 UI 卡死。阈值在基线后冻结，不预设全局比例承诺。

**IPC-PERF-01 实现结果（2026-12-22）**：主进程 `createIpcHandle` 已支持 opt-in 指标记录（`NTB_IPC_METRICS_FILE` 周期写出），只保留 channel 名、调用次数、请求/响应 JSON 字节数、p50/p95 handler 时长与进程内存，不保存负载值或错误消息；正常模式不启用计时/序列化。隔离脚本 `npm run bench:ipc` 在冷启动后对 11 个只读通道各 50 次调用得到 Top 10：`get-ai-providers`（111.185ms、平均响应 13,460B）、`search-directory`（79.162ms、8,164B）、`read-directory`（54.427ms、6,923B）居前，启动单次 `skills-list` / `ai-detect-local-models` 也进入榜单；内存 RSS 252.3MiB、heapUsed 25.4MiB。新增 `metrics.spec.ts`（5 例），与 SET-08 合并全量 314 文件 / 2150 用例通过。该结果仅建立基线，不改 handler 性能或数据协议；当时 `IPC-PERF-02` 待评审，后续已完成复测与优化（见下条）；测量定义与限制见 [IPC 基线报告](./engineering-baselines/ipc-performance.md)。

#### E-P1-3 Markdown / MathJax / Highlight / 导出按需加载

- 保留现有页面级 lazy route；MathJax 可在数学公式出现/预览实际需要时加载，highlight 可在代码块渲染时加载；Markdown parser/sanitizer 若基础预览必需，可在对应页面 chunk 静态加载，不为了“全动态”增加闪烁或重复解析。
- Mermaid 已有动态 import，优先验证它没有被其他 barrel 静态拉回首屏。
- Word/PPT/Excel 导出依赖当前由独立 Skill handler 按需加载；只有 chunk/load trace 证明确有首屏或常驻内存成本时才进一步拆分。

**验收**：构建 chunk report 证明重型代码不进入 app shell/无关页面；首次打开对应功能有 loading/error 降级；离线可用；渲染结果和安全净化行为不变；对比首屏 JS 与相关路由 chunk 大小/加载时间。

**BUNDLE-02 / BUNDLE-03 实现结果（2026-12-22）**：BUNDLE-02 把 `marked`、`DOMPurify`、`highlight.js/lib/common` 与 `mathjax-full`（含微信 `wechatMarkdown`）改为首次实际渲染/高亮/公式转换时动态加载，补齐 loading/error/重试和失败 Promise 清空；测量构建确认 entry 1,251,756B，37 页面 chunk 合计 4,630.0KiB（基线 7,082.9KiB），markdown/wechat/yaml 页面+静态闭包分别降至 1,194.3/1,269.3/162.5KiB，37/37 路由懒加载不变；两个 markdown/wechat 页面仍有 CodeMirror 1,063.9KiB 静态依赖（非本轮范围）。BUNDLE-03 发现并修复 Office handler 仍在 registry 静态 import 的问题：三个依赖改为首次 Skill 调用才 require 的 `handler-*.js` chunk，main 入口不再加载 Office 库，构建后直接执行三个 chunk 可生成 docx/pptx/xlsx。BUNDLE 相关新增 6 个 spec/23 例，全量 331 文件 / 2219 用例、`test:e2e` 与正常构建通过；完整数字/触发矩阵/限制见 [BUNDLE-02/03 实现报告](./engineering-baselines/bundle-lazy-loading.md)。

#### E-P1-4 动效与 reduced-motion 规范化

- 常规交互动画目标 ≤250ms；布局移动优先 transform/opacity，不持续触发 layout；必要的长动画列为明确例外。
- 保留当前 `prefers-reduced-motion` 覆盖并统一设计 token/mixin，避免某些组件绕过全局规则。
- 逐项核对用户提供的 0.3s 动效；当前已发现 `global/layout.css` 的 `slideDown 0.3s`，同时代码里已有多处 reduced-motion 规则。

**验收**：审计后的动效清单无未说明的 >250ms 常规微交互；系统减少动态效果时没有非必要动画；布局变化不因重排动画造成明显抖动；手动核验开/关 reduced-motion。

**MOTION-02 实现结果（2026-12-22）**：9 条无效复合 token 修正，transition 中 `all` 清零并改用显式视觉属性 token；reduced-motion 下复合 token 为 `none`、spinner 时长 0 并补全本地 `animation: none`，5 个仅减慢的无限动画改为停止，error-toast 300→220ms；xterm/CodeMirror 本地覆盖和 7 处 JS 平滑滚动 reduced-motion 守卫补齐。最终扫描 359 条声明全部有效，transition 无 >250ms，剩余 21 条 >250ms 均为功能性动画/搜索高亮且均有静态兜底。新增 `motionPolicy.spec.ts` 2 例；全量 331 文件 / 2219 用例、`test:e2e` 与构建通过。明确保留布局过渡（侧栏/进度条/拖拽/`grid-template-rows` 折叠等）和搜索高亮产品例外；未做真实系统 reduced-motion 的逐页人工帧验收。详见 [MOTION-02 整改报告](./engineering-baselines/motion-02-remediation.md)。

### E-P2：启动、扩展效率与长期内存

#### E-P2-1 启动初始化并行化

- 为 storage layout、config/crypto、SQLite、模块注册、MCP/CLI、窗口显示画出依赖 DAG。
- 只并行无依赖工作；配置、加密密钥和存储就绪前不可启动依赖服务；失败有降级和诊断。
- 去掉没有产品理由的 splash 固定等待；窗口可见时机由关键路径就绪决定，后台非关键服务完成后再更新状态。

**验收**：以冷启动多次测量 p50/p95，区分 splash 显示、首屏可交互和后台 ready；以基线确认改进；没有启动竞态、空白页或用户数据打开顺序错误。

**START-02 实现结果（2026-12-22）**：先将 window init 前移到 config/crypto/IPC 之后，再并行 retention、clipboard 与后台服务；移除 splash 1.5s 和 Linux 60ms 固定等待，改为轮询 renderer route-ready 标记后揭示，Linux 保留两帧绘制守卫并用迟到 splash 抑制防闪烁。评审目标已确认（visible p50≤1600/p95≤1900ms、window shown p50≤1300ms、20/20 ready 无 timeout）并全部通过：最终 visibleInteractive p50/p95 1350.97/1379.22ms（基线 2722.67/2768.64ms），window shown 1112.19/1139.72ms，app when-ready 948.42/974.61ms，顺序 20/20；5 次 hidden 冒烟 hidden-ready p50 1090.88ms。最终 20 次样本无 splash 显示记录；仅 Linux X11 实测，未做像素级空白页检查、其它平台与本轮 BUNDLE-03 的独立收益拆分。新增 readiness 4 例，全量 331 文件 / 2219 用例、e2e 与构建通过，详见 [START-02 优化报告](./engineering-baselines/startup-optimization.md)。

#### E-P2-2 ToolModule scaffold 与 MCP 安全评测

- 现有 `ntb-plugin` 是插件脚手架，不等于 ToolModule 开发脚手架。新增模板需能生成 shared manifest、view sidecar、main module sidecar、契约/结构测试和最小文档；无新增依赖。
- MCP eval 单独覆盖 read、write、destructive、拒绝、超时、allow-once、session grant、persistent grant、连接禁用和输出提示注入；每个样例写明风险分类和期望审批路径。
- eval 评估安全门控与运行结果，不把“模型成功调用工具”作为唯一指标；真实生产凭据不进入测试。

**验收**：新建示例模块可通过 `check:structure`、typecheck、lint 和最小 E2E；MCP 风险矩阵每个单元有测试，增加风险等级时测试失败能阻止合并。

**DX-01 / MCP-01 / MCP-02 实现结果（2026-12-22）**：DX-01 新增独立 ToolModule 脚手架 `ntb-module` / `npm run scaffold:module -- <id>`，生成 shared 清单+spec、renderer `index.vue`/`module.ts`、main sidecar、README，不自动注册，不生成 IPC/运行时代码，并通过真实临时示例的 structure/typecheck/lint/契约验证后清理。MCP-01 审计确认原 MCP 全为 write、high-risk 默认放行、skills-execute 绕过审批及 grant 作用域等缺口；MCP-02 采用保守决策：所有 MCP 统一 destructive 且不信任 readOnlyHint，Agent 审批通过后通过 WeakMap runtime/具体工具名的执行信号才允许 `executeSkill` 调 MCP，拒绝 `skills-execute`/custom_tools 直通；UI 改为“本次运行允许”，设置页显示“按破坏性操作处理”。eval 固定场景 8→12，新增 3 个 spec/约 24 例，风险矩阵、拒绝/超时、run/全局授权、连接禁用、执行层守卫与注入均有覆盖；全量 337 文件 / 2279 用例通过（详见计划记录）。残余：真实聊天会话级 grant、授权指纹/清理、后台任务继承、MCP 调用取消/中断、description/schema 注入、审计关联与邮件模板显式发送的直接工具调用尚未处理；DX 生成页面未做 Electron E2E。报告：[DX-01](./engineering-baselines/tool-module-scaffold.md)、[MCP-01 审计](./engineering-audits/mcp-risk-authorization-audit.md)、[MCP-02](./engineering-baselines/mcp-security-hardening.md)。

#### E-P2-3 Listener/Timer 与长会话内存治理

- 静态盘点全 renderer 的 `addEventListener/onXxx/subscribe/setInterval/setTimeout`，与 `onUnmounted/onDeactivated/dispose` 建立配对清单。
- Clipboard 已有卸载清理 listener/timer，可作为合规样例；重点审查路由缓存、聊天多会话、搜索、设置自动保存和长期后台任务。
- Chat 消息采用持久历史分页/按需加载；限制的是 renderer 常驻窗口和虚拟列表 DOM，不是用户历史数据。现有数据库 retention 策略继续负责持久数据清理。

**验收**：反复挂载/卸载目标页面后 listener/timer 数量回到基线；聊天消息从 100/1,000/10,000 条逐级测试，当前视图首批内容分页加载；搜索/跳转/导出仍能访问完整持久历史。

**LIFE-02 实现结果（2026-12-22）**：修复 Terminal 异步创建/关闭竞态（GAP-01）、卸载后异步注册/写状态（GAP-02）、弹层 `nextTick` window listener（GAP-03）、5 个拖拽 composable 清理（GAP-04）、SearchModal/database/chat timer/rAF 清理（GAP-05）及 Updates Store 按 Pinia 实例退订（GAP-06）；`useTerminal`/Clipboard/Dashboard/Chat/ChatView 均加销毁或代际守卫。新增 7 个 spec/31 例（含 50 次重复生命周期压力）与 `lifecycleTracker` 辅助；全量 331 文件 / 2219 用例、e2e 与构建通过。未补 AppShell/FileExplorer/Redis/Settings 的整页 50 次矩阵，真实 UI 内存曲线未测；LIFE-03 长会话分页/驻留仍未开始。详见 [LIFE-02 整改报告](./engineering-baselines/lifecycle-02-remediation.md)。

**LIFE-03 实现结果（2026-12-22）**：修正审计确认的“打开即拉全、renderer 驻留全量”问题：首批只取 60 条，顶部按钮按游标每次补 60 条；`messagesLoaded` 只代表完整历史，显式全量操作（发送/压缩/导出/分叉/Recipe/流恢复）以 200 条/页补齐，去掉 200 页硬截断；部分加载只保存元数据、不带 messages，卸载/切换使用代际守卫，问题栏采用只覆盖已加载的选项 (a)。新增 `useChatSessions.spec.ts`/`chatLongSessionFlow.spec.ts` 25 例并扩展 MessageList/useChatView；全量 337 文件 / 2279 用例通过。残留：问题栏旧历史需先加载、显式全量后仍驻留、无虚拟滚动/会话 LRU、仅按钮触发不自动滚动加载、真实 Electron 堆曲线未测。详见 [LIFE-03 报告](./engineering-baselines/chat-long-session-residency.md)。

## 4. 依赖与执行顺序

```text
E-P0-1 依赖边界审计 ──→ packaged clean-environment gate
E-P0-2 列表基线/交互要求 ──→ virtualization or pagination choice
E-P1-1 typed IPC/模块边界 ──→ 后续批量/分块协议演进
E-P1-2 性能剖析 ──→ 只改已确认热点
E-P1-3 bundle 基线 ──→ 定向 dynamic import
E-P1-4 动效审计 ──→ token/mixin 和组件整改
E-P2-1 初始化依赖 DAG ──→ 有证据的并行化
E-P2-2 架构契约 ──→ tool-module scaffold / MCP eval coverage
E-P2-3 lifecycle 审计 ──→ listener/timer 清理与历史分页
```

并行执行建议：E-P0-1 和 E-P0-2 可并行；E-P1-1 可与视觉动效审计并行；IPC 优化、启动并行化和生命周期修复必须先取各自基线，避免无目标的大重构。

## 5. 通用实施门槛

每个项目进入 Sprint 前补齐：负责人、代码 owner、基线测量、验收数据集、风险、回滚方式和所影响入口。完成条件包括：

- 需求验收通过，未把估算值伪装成用户数据；
- TypeScript、lint、format、unit/contract tests、构建和适用的 E2E 通过；
- Electron/IPC/renderer 的边界和权限仍由既有注册表/主进程校验；
- 10k+ 数据集、低配机器或 reduced-motion 等非 happy-path 用例有覆盖；
- 变更可逐模块回滚，不丢历史数据、不动用户的数据库容器和运行实例。

## 6. 与产品 P0 的关系

这份清单来自产品负责人提供的工程/风险方向，是**内部技术优先级输入**，不等同于真实用户研究证据。产品 P0 仍需验证用户流程与价值；工程 E-P0 可并行解决已确认的发布和大列表风险，但不应自动决定项目上下文工作台就是最终产品主线。

其中已经由桌面审查发现的部分实现：设置状态工厂已部分拆分、全局/组件 reduced-motion 已有基础、Mermaid 已动态导入、插件脚手架已有 CLI。后续工作应聚焦剩余缺口和验收，而不是把已完成部分重复列为新开发。
