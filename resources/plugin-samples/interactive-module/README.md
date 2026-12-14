# interactive-module-example

声明式交互模块示例插件。

- `apiVersion` 为 4。
- 模块使用 `ui` 声明表单与按钮，不包含 HTML、脚本或组件路径。
- 按钮的 `copy` 动作由宿主执行，文本支持 `{{输入 id}}` 占位符。
- 按钮的 `sandbox` 动作引用同一插件已声明的沙箱动作，并可把表单文本作为输入；首次运行仍需按沙箱权限确认。
- 输入支持 `minLength` / `maxLength` 等安全校验规则，宿主会在执行按钮动作前校验并显示错误。
- 节点支持递归 `section` 分组；按钮的 `resultFormat` 可设为 `markdown`，结果由宿主的安全 Markdown 渲染器展示。
- 节点支持 2–3 列 `columns` 布局；输入可通过 `format` 使用宿主提供的 `email` / `url` / `integer` 安全格式校验。
- 按钮支持 `reset` 动作，用于重置当前模块表单。
- 任意节点可通过 `when` 声明条件显示；隐藏字段不参与表单校验，也不会渲染到宿主页面。
- `when` 支持 `all` / `any` 逻辑组合；按钮可通过 `disabledWhen` 在满足条件时禁用。
- `steps` 节点提供宿主渲染的多步骤表单与上一步/下一步导航。
- 安装后进入「插件模块」页面即可打开交互表单。

需要声明 `modules` 与 `ui` 权限。若按钮动作类型为 `skill`，引用的技能必须属于当前插件。
