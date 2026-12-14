# sandboxed-html-module-example

沙箱静态 HTML 组件示例插件。

- `apiVersion` 为 4，声明 `modules`、`ui` 与高风险 `html` 权限。
- 模块的 `html` 节点由宿主放入沙箱 iframe 渲染。
- 宿主会移除脚本、链接、表单、meta/base 等元素与事件属性，并应用严格 CSP。
- iframe 禁用脚本、网络访问、表单与交互，仅用于静态 HTML/CSS 展示。
- 安装后进入「插件模块」页面即可查看示例卡片。
