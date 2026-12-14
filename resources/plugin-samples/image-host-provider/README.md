# image-host-provider

演示如何通过 `plugin.json` 的 `providers` 贡献一个图片上传 Provider 预设。

## 行为

- Provider 只声明上传接口、文件字段、响应 JSON 路径、地址前缀与文档链接；
- 实际上传由内置的「自定义 HTTP」上传器执行，不加载插件代码，也不新增 UI 代码；
- 在设置 → 图床配置中会出现「插件图床 Provider」区域，点击「填入自定义 HTTP」后检查并保存即可。

## 安装验收

1. 打开 NToolBox → 设置 → 扩展管理；
2. 从文件夹安装本目录；
3. 插件卡片会显示 `0x0.st` Provider；
4. 设置 → 图床配置中的插件 Provider 区域可将其填入自定义 HTTP 配置。

`providers` 字段规范与校验位于 `src/shared/pluginBundle.ts`。
