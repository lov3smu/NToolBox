import type { ToolModuleManifest } from './types.js'

export const templateCenterModule: ToolModuleManifest = {
  id: 'template-center',
  path: '/template-center',
  routeName: 'TemplateCenter',
  name: '模板中心',
  description: '可复用的文档、配置、SQL 与邮件模板',
  keywords: '模板 template 片段 snippet 复用 文档 配置 sql 邮件 email',
  icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">\n      <rect x="3" y="3" width="18" height="7" rx="1"/>\n      <rect x="3" y="14" width="8" height="7" rx="1"/>\n      <rect x="13" y="14" width="8" height="7" rx="1"/>\n    </svg>',
  menuGroup: 'content',
  dependencies: ['image-hosting'],
  skills: ['toolbox']
}
