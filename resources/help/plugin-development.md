NToolBox 插件是一个带 `plugin.json` 的目录，通过声明式贡献点向应用添加命令、模板、只读面板、模块页面、Provider 预设、沙箱动作、技能与连接器。当前插件 API 为 **v4**；宿主只解析清单与受控数据，不执行插件的渲染代码。

## 快速开始

**生成脚手架**：在 NToolBox 源码仓库执行下面的命令；如果已安装 `ntb-plugin` 命令，也可以直接执行 `ntb-plugin ./my-plugin --name my-plugin`。

```bash
node bin/ntb-plugin-init.mjs ./my-plugin --name my-plugin
```

**编辑清单**：修改生成的 `plugin.json`，按需添加贡献点与权限（见下方字段与示例）。

**安装插件**：打开 **设置 → 扩展管理 → 插件 → 安装插件 → 从本地目录添加**，选择包含 `plugin.json` 的插件目录。

**确认权限**：在安装预览中点击「预览权限」确认权限与贡献数量，再执行安装。

一个只声明命令的最小清单：

```json
{
  "name": "my-plugin",
  "version": "0.1.0",
  "apiVersion": 4,
  "description": "示例插件",
  "author": "",
  "permissions": ["commands"],
  "commands": [
    {
      "id": "open-json",
      "title": "打开 JSON 解析",
      "subtitle": "跳转到内置工具",
      "action": "navigate",
      "target": "/json-parser"
    }
  ]
}
```

## `plugin.json` 基础字段

- `name`：必填，小写字母、数字与连字符，必须以字母或数字开头，最长 32 位；安装后以它作为插件标识。
- `version`：建议填写，字母数字开头，最长 32 位。
- `apiVersion`：当前为 `4`，新插件请写 `4`；`panels` 与 `providers` 至少需要 `2`，`modules` 至少需要 `3`，交互界面 `ui` 至少需要 `4`。
- `description`：可选，最多 500 字符。
- `author`：可选，最多 100 字符。
- `permissions`：权限数组。插件至少包含一个技能、连接器、命令、模板、沙箱动作、面板、模块或 Provider。

### 权限清单

- `commands`：注册命令与快捷动作（低风险）
- `templates`：注入模板（低风险）
- `connectors`：连接外部 MCP 服务（高风险）
- `skills`：安装并运行插件技能（中风险）
- `sandbox`：执行声明式沙箱动作（中风险）
- `panels`：展示只读 Markdown 面板（低风险）
- `modules`：注册模块页面（低风险）
- `ui`：渲染声明式交互界面（中风险）
- `html`：渲染沙箱 HTML 组件（高风险）
- `providers`：贡献 Provider 预设（中风险）

建议始终显式声明 `permissions`。如果省略，宿主会按实际使用的贡献自动推导；一旦显式声明，则必须覆盖所有用到的能力，否则安装会被拒绝。

## 声明式贡献点

### 命令 `commands`

每个命令包含 `id`、`title`，以及可选的 `subtitle`、`keywords`、`action`、`target`。`action` 支持：

- `navigate`：`target` 为可见工具路径（如 `/json-parser`、`/chat`）或 `/settings`。
- `settings`：`target` 为设置页签 ID（如 `general`、`extensions`、`storage`）。
- `send`：`target` 为接收文本的目标路径（如 `/staging`、`/chat`、`/database`），同时必须提供非空的 `text`。

安装后命令会出现在全局搜索与快捷命令面板中。

### 模板 `templates`

模板包含 `id`、`name`、`content`，以及可选的 `description`、`category`、`targetPath`、`tags`。

- `category` 支持 `docs`、`config`、`data`，缺省为 `docs`。
- `targetPath` 只能是文本发送目标路径。
- 模板最多 32 个，内容最多 20000 字符。

### 只读面板 `panels`

面板用于在扩展管理或命令面板中展示只读说明。字段为 `id`、`title`、`description`、`format`、`content`；当前 `format` 只支持 `markdown`。

- 最多 8 个，每个 `content` 最多 20000 字符。
- 内容只按 Markdown 渲染，不执行脚本或外部代码。

### 模块 `modules`

模块会在「插件模块」页面生成独立入口，地址为 `/plugin-module/:plugin/:module`。每个模块包含 `id`、`title`、可选的 `description`、`keywords`，以及下列至少一项：

- `panelId`：引用同一插件 `panels` 中声明的面板，只读展示该面板内容。
- `ui`：声明式交互界面，需要 `apiVersion >= 4`、`ui` 权限与 `modules` 权限。

最多 8 个模块。模块页面还支持在 **设置 → 工具模块 → 插件模块** 中单独停用与重新启用。

只读模块示例：

```json
{
  "panels": [
    {
      "id": "team-guide",
      "title": "团队规范",
      "content": "# 团队规范\n\n- 提交前运行测试"
    }
  ],
  "modules": [
    {
      "id": "team-guide",
      "title": "团队规范速览",
      "panelId": "team-guide",
      "keywords": "团队 规范"
    }
  ]
}
```

#### 交互界面 `ui`

`ui` 是一个节点数组，最多 64 个节点；`section`、`columns`、`steps` 可以递归嵌套，最大深度 3 层。支持的节点：

- `heading`：`text`、`level`（1/2/3）
- `text`：`text`
- `alert`：`text`、`tone`（`info` / `success` / `warning` / `danger`）
- `divider`：分隔线
- `section`：`title`、`description`、`nodes`
- `columns`：`columns`，即 2–3 个节点数组列
- `steps`：`title`、`description`、`steps`（2–8 个步骤，每项含 `title`、`description`、`nodes`）
- `input`：`id`、`label`、`inputType`（`text` / `textarea` / `number`）、`placeholder`、`defaultValue`、`required`、`help`
- `input` 校验：`minLength`、`maxLength`、`min`、`max`，以及受控格式 `format`（`email` / `url` / `integer`）
- `select`：`id`、`label`、`options`（最多 20 个 `{label, value}`，value 不可重复）、`defaultValue`、`required`、`help`
- `switch`：`id`、`label`、`defaultValue`、`help`
- `button`：`label`、`variant`（`primary` / `ghost`）、`action`、`resultFormat`（`text` / `markdown`）、`disabledWhen`
- `html`：`title`、`height`（40–600）、`html`，需要高风险的 `html` 权限

`html` 节点由宿主移除脚本、链接、表单、内嵌框架与危险属性后，放入无脚本、无网络、不可交互并带严格 CSP 的沙箱 iframe 中，仅用于静态 HTML/CSS 展示。

#### 条件显示与禁用

任意节点都可以声明 `when`：

- 叶子条件：`{ "input": "输入 id", "op": "equals", "value": "值" }`
- `op` 支持 `equals`、`notEquals`、`contains`、`greaterThan`、`lessThan`、`isEmpty`、`notEmpty`
- 逻辑组合：`{ "all": [条件...] }` 或 `{ "any": [条件...] }`

输入 id 在全部分组与步骤之间必须唯一。条件由宿主按当前表单值计算，不执行表达式或插件代码；隐藏节点不渲染，也不参与校验。按钮可以用 `disabledWhen` 声明条件禁用。

#### 按钮动作

- `copy`：`{ "type": "copy", "text": "要复制的文本" }`
- `skill`：`{ "type": "skill", "skill": "技能名", "action": "可选动作", "params": { "参数": "值" } }`，技能必须属于当前插件，仍走技能授权与沙箱
- `sandbox`：`{ "type": "sandbox", "actionId": "沙箱动作 id", "text": "可选输入文本" }`，只能引用当前插件已声明的沙箱动作，结果按动作声明写入剪贴板或发送通知
- `reset`：`{ "type": "reset" }`，重置当前表单

文本字段、技能参数与沙箱动作文本支持 `{{输入 id}}` 占位符，例如 `"text": "{{note}}"`。

示例：

```json
{
  "id": "quick-note",
  "title": "快捷笔记",
  "ui": [
    {
      "type": "input",
      "id": "note",
      "label": "内容",
      "inputType": "textarea",
      "required": true,
      "maxLength": 500
    },
    { "type": "divider" },
    {
      "type": "button",
      "label": "复制内容",
      "action": { "type": "copy", "text": "{{note}}" }
    },
    {
      "type": "button",
      "label": "重置",
      "variant": "ghost",
      "action": { "type": "reset" }
    }
  ]
}
```

### 沙箱动作 `sandbox`

沙箱动作在 `sandbox.actions` 中声明，支持 `toolbox`、`http`、`storage` 三类内置操作，最多 16 个动作。每个动作至少包含 `id`、`title` 与 `op`，并可声明 `description`、`params`、`output`（`clipboard` / `notification`）。

```json
{
  "sandbox": {
    "actions": [
      {
        "id": "upper",
        "title": "转大写",
        "op": "toolbox",
        "params": { "action": "text", "operation": "upper" },
        "output": "clipboard"
      }
    ]
  }
}
```

- `toolbox` 使用应用内置的编码、文本、正则与模板工具；`http` 只允许访问动作声明的主机与 HTTP(S) 地址；`storage` 使用按插件隔离且限额的本地数据。
- 每个动作需要的权限在安装时自动派生；首次运行会按插件清单与版本哈希弹窗确认，授权后同一版本不再重复询问。
- 沙箱动作不运行插件代码，也不允许新增依赖。

### Provider 预设 `providers`

`providers` 用于向「图床配置」贡献内置自定义 HTTP 上传器的预设表单，当前 `kind` 只支持 `image-host`。字段包括 `id`、`name`、`description`、`url`、`field`、`responsePath`、`urlPrefix`、`docsUrl`、`docsLabel`。

```json
{
  "providers": [
    {
      "id": "example-host",
      "kind": "image-host",
      "name": "Example Host",
      "url": "https://example.com/upload",
      "field": "file"
    }
  ]
}
```

预设只会填入内置表单，不会注册新的上传实现或执行插件代码，最多 8 个。

### 技能 `skills`

`skills` 是插件内技能目录的相对路径数组，最多 32 个；磁盘相对路径必须是有效路径。安装时宿主会把这些目录作为用户技能安装到用户技能目录，受技能授权与沙箱约束。

- 每个技能目录必须有 `skill.json`，字段与 `parameters` 约定参考仓库 `src/main/skills/AGENTS.md`。
- 技能可以声明 `handler`（已可直接运行的 JavaScript 文件，例如 `handler.js`），或声明 `promptTemplate`。
- 第三方技能的脚本会先按内容哈希请求原生授权，再在子进程沙箱中执行；沙箱内 handler 必须自包含，不能包含相对导入或 `require`，且 `database`、`snapshots`、`runChat` 等上下文不可用。
- 技能名称不能与内置技能或其他插件冲突。

### 连接器 `connectors`

`connectors` 是 MCP 连接器配置数组，最多 16 个，传输类型支持 `stdio`、`http`、`sse`，字段遵循 `src/shared/mcp.ts` 的 `normalizeMcpServer`。

```json
{
  "connectors": [
    {
      "name": "filesystem",
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-filesystem", "/path/to/workspace"]
    }
  ]
}
```

- 连接器 `name` 必须唯一，且只能由小写字母、数字与连字符组成。
- 新安装的连接器默认停用，需要在扩展管理中手动启用。
- `npx` 启动的连接器会在子进程中运行外部包，请只启用可信来源。

## 数量与大小限制

- 技能最多 32 个、连接器最多 16 个
- 命令最多 32 个、模板最多 32 个、面板最多 8 个
- 模块最多 8 个、Provider 最多 8 个、沙箱动作最多 16 个
- `ui` 最多 64 个节点，嵌套深度最多 3 层，`steps` 最多 8 步
- 每个 `select` 最多 20 个选项，输入 id 必须唯一

## 示例插件

仓库内置示例位于 `resources/plugin-samples/`，可直接通过「从本地目录添加」安装验收：

- `readonly-panel/`：只读 Markdown 面板
- `readonly-module/`：引用面板的只读模块页面
- `image-host-provider/`：图床 Provider 预设
- `interactive-module/`：声明式交互模块（输入、按钮、沙箱动作、多步骤表单）
- `sandboxed-html-module/`：沙箱静态 HTML 组件

## 安装与生命周期

- 插件安装、更新、回滚与卸载统一在 **设置 → 扩展管理 → 插件** 中完成；停用插件会同时停用它的技能、连接器、模块与入口。
- 更新会保留原插件的启用状态与连接器状态；失败时回滚到备份。
- 模块可以在 **设置 → 工具模块 → 插件模块** 中单独停用，不会停用整个插件。
- 插件需要显式声明的权限与风险会在安装预览中展示，安装前请确认来源可信。

## 排查

- `plugin.json` 解析失败时，安装会返回具体字段错误；对照上述字段说明检查类型、枚举值与必填项。
- 安装了模块却看不到入口时，检查插件是否启用、模块是否在设置 → 工具模块中被停用，以及 `panelId` 是否引用了同一插件中存在的面板。
- `npx` 或外部命令启动的连接器需要本机可用的 Node.js 工具链；连接器默认停用，不会在安装时自动启动。
- 需要扩展清单字段时，以仓库 `src/shared/pluginBundle.ts` 的校验与 `resources/plugin-samples/` 示例为准。
