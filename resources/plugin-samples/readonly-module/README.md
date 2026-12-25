# readonly-module-example

只读模块示例插件。

- `apiVersion` 为 3。
- `panels` 声明一个 Markdown 面板，`modules` 引用该面板生成一个插件模块页面。
- 在 NToolBox 中打开 扩展管理 → 插件 → 从文件夹安装，选择本目录。
- 安装后进入「插件模块」页面即可打开该模块；模块页面只渲染面板 Markdown，不执行插件代码。

需要声明 `panels` 与 `modules` 权限。模块必须引用同一插件中已声明的面板。
