# readonly-panel-example

只读面板示例插件。

- `plugin.json` 只声明一个 Markdown 面板，不包含技能、连接器或沙箱动作，也不执行任何插件代码。
- 在 NToolBox 中打开 扩展管理 → 插件 → 从文件夹安装，选择本目录。
- 安装后点击「团队规范速览」即可打开只读面板。

面板内容与清单一起参与权限校验：需要声明 `panels` 权限，并且 `apiVersion` 至少为 2。
