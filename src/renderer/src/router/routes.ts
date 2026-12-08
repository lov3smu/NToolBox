import type { RouteRecordRaw } from 'vue-router'

export const routes: RouteRecordRaw[] = [
  {
    path: '/',
    name: 'Dashboard',
    meta: { title: 'Dashboard' },
    component: () => import('@/views/dashboard/index.vue')
  },
  {
    path: '/sql-generator',
    name: 'SqlGenerator',
    meta: { title: 'SqlGenerator' },
    component: () => import('@/views/sql-generator/index.vue')
  },
  {
    path: '/market',
    name: 'Market',
    meta: { title: 'Market' },
    component: () => import('@/views/market/index.vue')
  },
  {
    path: '/settings',
    name: 'Settings',
    meta: { title: 'Settings' },
    component: () => import('@/views/settings/index.vue')
  },
  {
    path: '/password-manager',
    name: 'PasswordManager',
    meta: { title: 'PasswordManager' },
    component: () => import('@/views/password-manager/index.vue')
  },
  {
    path: '/profiles',
    name: 'Profiles',
    meta: { title: 'Profiles' },
    component: () => import('@/views/profiles/index.vue')
  },
  {
    path: '/cron',
    name: 'Cron',
    meta: { title: 'Cron' },
    component: () => import('@/views/cron/index.vue')
  },
  {
    path: '/unixtimestamp',
    name: 'UnixTimestamp',
    meta: { title: 'UnixTimestamp' },
    component: () => import('@/views/unix-timestamp/index.vue')
  },
  {
    path: '/yaml-editor',
    name: 'YamlEditor',
    meta: { title: 'YamlEditor' },
    component: () => import('@/views/yaml-editor/index.vue')
  },
  {
    path: '/file-manager',
    name: 'FileManager',
    meta: { title: 'FileManager' },
    component: () => import('@/views/file-manager/index.vue')
  },
  {
    path: '/image-viewer',
    name: 'ImageViewer',
    meta: { title: 'ImageViewer' },
    component: () => import('@/views/image-viewer/index.vue')
  },
  {
    path: '/image-hosting',
    name: 'ImageHosting',
    meta: { title: 'ImageHosting' },
    component: () => import('@/views/image-hosting/index.vue')
  },
  {
    path: '/markdown-editor',
    name: 'MarkdownEditor',
    meta: { title: 'MarkdownEditor' },
    component: () => import('@/views/markdown/index.vue')
  },
  {
    path: '/wechat-formatter',
    name: 'WechatFormatter',
    meta: { title: 'WechatFormatter' },
    component: () => import('@/views/wechat-formatter/index.vue')
  },
  {
    path: '/clipboard',
    name: 'Clipboard',
    meta: { title: 'Clipboard' },
    component: () => import('@/views/clipboard/index.vue')
  },
  {
    path: '/staging',
    name: 'Staging',
    meta: { title: 'Staging' },
    component: () => import('@/views/staging/index.vue')
  },
  {
    path: '/recipes',
    name: 'Recipes',
    meta: { title: 'Recipes' },
    component: () => import('@/views/recipes/index.vue')
  },
  {
    path: '/scheduled-tasks',
    name: 'ScheduledTasks',
    meta: { title: 'ScheduledTasks' },
    component: () => import('@/views/scheduled-tasks/index.vue')
  },
  {
    path: '/automation',
    name: 'Automation',
    meta: { title: 'Automation' },
    component: () => import('@/views/automation/index.vue')
  },
  {
    path: '/json-parser',
    name: 'JsonParser',
    meta: { title: 'JsonParser' },
    component: () => import('@/views/json-parser/index.vue')
  },
  {
    path: '/html-viewer',
    name: 'HtmlViewer',
    meta: { title: 'HtmlViewer' },
    component: () => import('@/views/html-viewer/index.vue')
  },
  {
    path: '/text-toolbox',
    name: 'TextToolbox',
    meta: { title: 'TextToolbox' },
    component: () => import('@/views/text-toolbox/index.vue')
  },
  {
    path: '/text-diff',
    name: 'TextDiff',
    meta: { title: 'TextDiff' },
    component: () => import('@/views/text-diff/index.vue')
  },
  {
    path: '/regex-tester',
    name: 'RegexTester',
    meta: { title: 'RegexTester' },
    component: () => import('@/views/regex-tester/index.vue')
  },
  {
    path: '/codec',
    name: 'Codec',
    meta: { title: 'Codec' },
    component: () => import('@/views/codec/index.vue')
  },
  {
    path: '/http-client',
    name: 'HttpClient',
    meta: { title: 'HttpClient' },
    component: () => import('@/views/http-client/index.vue')
  },
  {
    path: '/activity',
    name: 'ActivityTimeline',
    meta: { title: 'ActivityTimeline' },
    component: () => import('@/views/activity/index.vue')
  },
  {
    path: '/system-tools',
    name: 'SystemTools',
    meta: { title: 'SystemTools' },
    component: () => import('@/views/system-tools/index.vue')
  },
  {
    path: '/template-center',
    name: 'TemplateCenter',
    meta: { title: 'TemplateCenter' },
    component: () => import('@/views/template-center/index.vue')
  },
  {
    path: '/chat',
    name: 'Chat',
    meta: { title: 'Chat' },
    component: () => import('@/views/chat/index.vue')
  },
  {
    path: '/memory',
    name: 'Memory',
    meta: { title: 'Memory' },
    component: () => import('@/views/memory/index.vue')
  },
  {
    path: '/database',
    name: 'Database',
    meta: { title: 'Database' },
    component: () => import('@/views/database/index.vue')
  }
]
