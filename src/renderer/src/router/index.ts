import { createRouter, createWebHashHistory } from 'vue-router'

const routes = [
  {
    path: '/',
    name: 'Dashboard',
    component: () => import('@/views/Dashboard.vue')
  },
  {
    path: '/sql-generator',
    name: 'SqlGenerator',
    component: () => import('@/views/SqlScriptGenerator.vue')
  },
  {
    path: '/market',
    name: 'Market',
    component: () => import('@/views/ExtensionMarket.vue')
  },
  {
    path: '/settings',
    name: 'Settings',
    component: () => import('@/views/Settings.vue')
  },
  {
    path: '/password-manager',
    name: 'PasswordManager',
    component: () => import('@/views/PasswordManager.vue')
  },
  {
    path: '/profiles',
    name: 'Profiles',
    component: () => import('@/views/Profiles.vue')
  },
  {
    path: '/cron',
    name: 'Cron',
    component: () => import('@/views/Cron.vue')
  },
  {
    path: '/unixtimestamp',
    name: 'UnixTimestamp',
    component: () => import('@/views/UnixTimestamp.vue')
  },
  {
    path: '/yaml-editor',
    name: 'YamlEditor',
    component: () => import('@/views/YamlEditor.vue')
  },
  {
    path: '/file-manager',
    name: 'FileManager',
    component: () => import('@/views/FileManager.vue')
  },
  {
    path: '/image-viewer',
    name: 'ImageViewer',
    component: () => import('@/views/ImageViewer.vue')
  },
  {
    path: '/image-hosting',
    name: 'ImageHosting',
    component: () => import('@/views/ImageHosting.vue')
  },
  {
    path: '/markdown-editor',
    name: 'MarkdownEditor',
    component: () => import('@/views/Markdown.vue')
  },
  {
    path: '/wechat-formatter',
    name: 'WechatFormatter',
    component: () => import('@/views/WechatFormatter.vue')
  },
  {
    path: '/clipboard',
    name: 'Clipboard',
    component: () => import('@/views/Clipboard.vue')
  },
  {
    path: '/staging',
    name: 'Staging',
    component: () => import('@/views/Staging.vue')
  },
  {
    path: '/recipes',
    name: 'Recipes',
    component: () => import('@/views/Recipes.vue')
  },
  {
    path: '/scheduled-tasks',
    name: 'ScheduledTasks',
    component: () => import('@/views/ScheduledTasks.vue')
  },
  {
    path: '/automation',
    name: 'Automation',
    component: () => import('@/views/Automation.vue')
  },
  {
    path: '/json-parser',
    name: 'JsonParser',
    component: () => import('@/views/JsonParser.vue')
  },
  {
    path: '/html-viewer',
    name: 'HtmlViewer',
    component: () => import('@/views/HtmlViewer.vue')
  },
  {
    path: '/text-toolbox',
    name: 'TextToolbox',
    component: () => import('@/views/TextToolbox.vue')
  },
  {
    path: '/text-diff',
    name: 'TextDiff',
    component: () => import('@/views/TextDiff.vue')
  },
  {
    path: '/regex-tester',
    name: 'RegexTester',
    component: () => import('@/views/RegexTester.vue')
  },
  {
    path: '/codec',
    name: 'Codec',
    component: () => import('@/views/Codec.vue')
  },
  {
    path: '/http-client',
    name: 'HttpClient',
    component: () => import('@/views/HttpClient.vue')
  },
  {
    path: '/activity',
    name: 'ActivityTimeline',
    component: () => import('@/views/ActivityTimeline.vue')
  },
  {
    path: '/system-tools',
    name: 'SystemTools',
    component: () => import('@/views/SystemTools.vue')
  },
  {
    path: '/template-center',
    name: 'TemplateCenter',
    component: () => import('@/views/TemplateCenter.vue')
  },
  {
    path: '/chat',
    name: 'Chat',
    component: () => import('@/views/Chat.vue')
  },
  {
    path: '/memory',
    name: 'Memory',
    component: () => import('@/views/KnowledgeSources.vue')
  },
  {
    path: '/database',
    name: 'Database',
    component: () => import('@/views/Database.vue')
  }
]

const router = createRouter({
  history: createWebHashHistory(),
  routes
})

export default router
