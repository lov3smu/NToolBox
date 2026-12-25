import { clipboardHistory, clipboardSetPaused, getConfig, openSettings, patchConfig, pluginsRunAction } from '@/ipc'
import { openPluginPanel, openUpdateCenter, openWorkOutput, openWorkOverview, useToast } from '@/composables'
import { iconSvg } from '@/icons'
import { t } from '@/i18n'
import { copyToClipboard } from '@/utils/clipboard'
import { LOCALE_OPTIONS } from '@shared/i18n'
import { MENU_GROUP_LABELS, SETTINGS_PATH, getSplitTools, getVisibleTools } from '@shared/navTools'
import { SETTINGS_TAB_ITEMS } from '@shared/settingsTabs'
import { UPDATE_NOTIFICATION_TARGET } from '@shared/notifications'
import type { SmartSearchAction } from '@shared/smartSearch'

const SETTINGS_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
  <circle cx="12" cy="12" r="3"/>
  <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/>
</svg>`

const UPDATE_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
  <path d="M21 12a9 9 0 1 1-2.64-6.36"/>
  <polyline points="21 3 21 9 15 9"/>
</svg>`

const PLUGIN_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
  <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/>
  <polyline points="3.27 6.96 12 12.01 20.73 6.96"/>
  <line x1="12" y1="22.08" x2="12" y2="12"/>
</svg>`

export const ACTION_GROUP_LABELS = Object.freeze({
  smart: '智能推荐',
  tool: '工具',
  split: '分屏',
  resource: '资源',
  message: '消息',
  output: '成果',
  snippet: '片段',
  notification: '通知',
  command: '命令',
  settings: '设置',
  plugin: '插件',
  recent: '最近动作'
})

const SNIPPET_KIND_LABELS = Object.freeze({
  staging: '暂存架',
  'clipboard-snippet': '剪贴板片段'
})

const THEME_CHOICES = [
  { id: 'light', label: '明亮', icon: 'sun', keywords: 'theme light 亮色 浅色 明亮 外观' },
  { id: 'dark', label: '暗黑', icon: 'moon', keywords: 'theme dark 暗色 深色 暗黑 夜间 外观' },
  { id: 'system', label: '跟随系统', icon: 'monitor', keywords: 'theme system auto 跟随系统 外观' }
]

const FONT_SIZE_ORDER = ['small', 'medium', 'large', 'xlarge']
const FONT_SIZE_LABELS = { small: '小', medium: '标准', large: '大', xlarge: '特大' }

const THEME_STYLE_CHOICES = [
  { id: 'sapphire', label: '蓝宝石', keywords: 'theme style sapphire 蓝宝石 主题风格 配色' },
  { id: 'forest', label: '森林', keywords: 'theme style forest 森林 主题风格 配色' },
  { id: 'mint', label: '薄荷', keywords: 'theme style mint 薄荷 主题风格 配色' },
  { id: 'bee', label: '蜜蜂', keywords: 'theme style bee 蜜蜂 主题风格 配色' },
  { id: 'parchment', label: '羊皮纸', keywords: 'theme style parchment sepia 羊皮纸 主题风格 配色' }
]

export function buildSearchActions({
  navigate,
  addRecent,
  pluginCommands = [],
  sendText,
  openSplit,
  currentPath = '',
  templates = [],
  connections = [],
  httpHistory = [],
  imageHostHistory = [],
  clipboardEntries = [],
  recentDocs = [],
  dbSnippets = [],
  recipes = [],
  sessions = [],
  works = [],
  messages = [],
  outputs = [],
  snippets = [],
  notifications = [],
  searchQuery = '',
  disabledModules = []
}) {
  const { showSuccess, showError, showInfo } = useToast()

  async function applyTheme(theme, label) {
    const ok = await patchConfig({ appearance: { theme } })
    if (ok) showSuccess(t('主题已切换为{theme}', { theme: t(label) }))
    else showError(t('设置保存失败'))
  }

  async function applyThemeStyle(style, label) {
    const ok = await patchConfig({ appearance: { theme_style: style } })
    if (ok) showSuccess(t('主题风格已切换为{style}', { style: t(label) }))
    else showError(t('设置保存失败'))
  }

  async function applyLanguage(value, label) {
    const ok = await patchConfig({ appearance: { language: value } })
    if (ok) showSuccess(t('界面语言已切换为{language}', { language: label }))
    else showError(t('设置保存失败'))
  }

  async function toggleClipboardPause() {
    const state = await clipboardHistory()
    const paused = state?.paused === true
    const next = await clipboardSetPaused(!paused)
    if (typeof next === 'boolean') showSuccess(next ? t('已暂停记录剪贴板') : t('已恢复记录剪贴板'))
    else showError(t('操作失败'))
  }

  async function runPluginSandbox(command) {
    const result = await pluginsRunAction(command.plugin, command.target)
    if (!result?.success) {
      if (!result?.canceled) showError(result?.error || t('插件动作运行失败'))
      return
    }
    showSuccess(
      result.outputMode === 'notification'
        ? t('已运行「{title}」，结果已发送通知', { title: command.title })
        : t('已运行「{title}」，结果已复制到剪贴板', { title: command.title })
    )
  }

  async function copyResourceText(text) {
    if (!text) return
    const ok = await copyToClipboard(text)
    if (ok) showSuccess(t('已复制到剪贴板'))
    else showError(t('复制失败'))
  }

  async function stepFontSize(direction) {
    const config = await getConfig()
    const current = config?.appearance?.font_size
    const index = FONT_SIZE_ORDER.includes(current) ? FONT_SIZE_ORDER.indexOf(current) : 1
    const nextIndex = Math.min(FONT_SIZE_ORDER.length - 1, Math.max(0, index + direction))
    if (nextIndex === index) {
      showInfo(t(direction > 0 ? '已使用最大字号' : '已使用最小字号'))
      return
    }
    const next = FONT_SIZE_ORDER[nextIndex]
    const ok = await patchConfig({ appearance: { font_size: next } })
    if (ok) showSuccess(t('字号已切换为{size}', { size: t(FONT_SIZE_LABELS[next]) }))
    else showError(t('设置保存失败'))
  }

  const toolActions = getVisibleTools(disabledModules).map((tool) => ({
    id: `tool:${tool.path}`,
    group: 'tool',
    menuGroup: tool.menuGroup,
    categoryLabel: MENU_GROUP_LABELS[tool.menuGroup],
    title: tool.name,
    subtitle: tool.description,
    icon: tool.icon,
    keywords: [tool.keywords, tool.path, MENU_GROUP_LABELS[tool.menuGroup]].filter(Boolean).join(' '),
    run: () => {
      addRecent?.(tool)
      if (tool.path === SETTINGS_PATH) openSettings()
      else navigate(tool.path)
    }
  }))

  const splitActions = openSplit
    ? getSplitTools(disabledModules)
        .filter((tool) => tool.path !== currentPath)
        .map((tool) => ({
          id: `split:${tool.path}`,
          group: 'split',
          menuGroup: tool.menuGroup,
          title: tool.name,
          subtitle: '在分屏打开',
          icon: tool.icon,
          keywords: [tool.keywords, tool.path, `分屏 split ${MENU_GROUP_LABELS[tool.menuGroup]}`]
            .filter(Boolean)
            .join(' '),
          run: () => {
            addRecent?.(tool)
            openSplit(tool.path)
          }
        }))
    : []

  const trimmedQuery = String(searchQuery || '').trim()
  const resourceActions = [
    ...(Array.isArray(templates) ? templates : []).map((template) => ({
      id: `template:${template.id}`,
      group: 'resource',
      categoryLabel: '模板',
      title: template.name,
      subtitle: template.description || '',
      icon: iconSvg('file-text'),
      keywords: [template.id, template.description, ...(template.tags || []), '模板 template']
        .filter(Boolean)
        .join(' '),
      run: () => navigate(`/template-center?template=${encodeURIComponent(template.id)}`)
    })),
    ...(Array.isArray(connections) ? connections : []).map((conn) => {
      const name = String(conn?.name || '').trim()
      const engine = String(conn?.engine || 'mysql')
      const host = String(conn?.host || '')
      const port = conn?.port ? `:${conn.port}` : ''
      return {
        id: `connection:${name}`,
        group: 'resource',
        categoryLabel: '连接',
        title: name,
        subtitle: [engine, `${host}${port}`, conn?.database].filter(Boolean).join(' · '),
        icon: iconSvg('database'),
        keywords: [name, engine, host, conn?.database, conn?.group, '连接 connection database']
          .filter(Boolean)
          .join(' '),
        run: () => navigate(`/database?connect=${encodeURIComponent(name)}`)
      }
    }),
    ...(Array.isArray(httpHistory) ? httpHistory : []).map((entry) => ({
      id: `http:${entry.method} ${entry.url}`,
      group: 'resource',
      categoryLabel: 'HTTP 历史',
      title: `${entry.method} ${entry.url}`,
      subtitle: 'HTTP 客户端历史请求',
      icon: iconSvg('globe'),
      keywords: `http request 历史 ${entry.method} ${entry.url}`,
      run: () =>
        navigate(`/http-client?method=${encodeURIComponent(entry.method)}&url=${encodeURIComponent(entry.url)}`)
    })),
    ...(Array.isArray(imageHostHistory) ? imageHostHistory : []).map((entry) => ({
      id: `image-host:${entry.id || entry.url}`,
      group: 'resource',
      categoryLabel: '图床历史',
      title: entry.name || entry.url,
      subtitle: [entry.providerName, entry.url].filter(Boolean).join(' · '),
      icon: iconSvg('image'),
      keywords: ['图床 image host 上传', entry.name, entry.url].filter(Boolean).join(' '),
      run: () => copyResourceText(entry.url)
    })),
    ...(Array.isArray(clipboardEntries) ? clipboardEntries : [])
      .filter((entry) => entry?.type === 'text' && typeof entry.text === 'string' && entry.text.trim())
      .map((entry) => ({
        id: `clipboard:${entry.id}`,
        group: 'resource',
        categoryLabel: '剪贴板',
        title: entry.text.trim().slice(0, 80),
        subtitle: '剪贴板文本',
        icon: iconSvg('copy'),
        keywords: `剪贴板 clipboard ${entry.text}`,
        run: () => copyResourceText(entry.text)
      })),
    ...(Array.isArray(recentDocs) ? recentDocs : []).map((doc) => ({
      id: `document:${doc.path}`,
      group: 'resource',
      categoryLabel: '最近文档',
      title: doc.name || doc.path,
      subtitle: doc.path,
      icon: iconSvg('file-text'),
      keywords: ['markdown 文档 document', doc.name, doc.path].filter(Boolean).join(' '),
      run: () => navigate(`/markdown-editor?doc=${encodeURIComponent(doc.path)}`)
    })),
    ...(Array.isArray(recipes) ? recipes : []).map((recipe) => ({
      id: `recipe:${recipe.id}`,
      group: 'resource',
      categoryLabel: 'Recipe',
      title: recipe.name || t('未命名 Recipe'),
      subtitle: t('{p0} 个步骤', { p0: recipe.steps.length }),
      icon: iconSvg('shuffle'),
      keywords: ['recipe 链 流程', recipe.name].filter(Boolean).join(' '),
      run: () => navigate(`/recipes?recipe=${encodeURIComponent(recipe.id)}`)
    })),
    ...(Array.isArray(sessions) ? sessions : []).map((session) => ({
      id: `session:${session.id}`,
      group: 'resource',
      categoryLabel: '会话',
      title: session.title || t('新会话'),
      subtitle: [session.workspace, session.model].filter(Boolean).join(' · '),
      icon: iconSvg('message-square'),
      keywords: ['会话 session chat', session.title, session.workspace, session.model].filter(Boolean).join(' '),
      run: () => navigate(`/chat?session=${encodeURIComponent(session.id)}`)
    })),
    ...(Array.isArray(works) ? works : []).map((work) => {
      const sourceLabel =
        work.source === 'scheduled' ? t('计划任务') : work.source === 'automation' ? t('本地自动化') : t('AI 会话')
      const path =
        work.source === 'chat'
          ? `/chat?session=${encodeURIComponent(work.sourceId)}`
          : work.source === 'scheduled'
            ? `/scheduled-tasks?task=${encodeURIComponent(work.sourceId)}`
            : `/automation?run=${encodeURIComponent(work.sourceId)}`
      return {
        id: `work:${work.id || `${work.source}:${work.sourceId}`}`,
        group: 'resource',
        categoryLabel: '任务',
        title: work.title || t('未命名任务'),
        subtitle: [sourceLabel, work.workspace].filter(Boolean).join(' · '),
        icon: iconSvg(work.source === 'scheduled' ? 'clock' : work.source === 'automation' ? 'zap' : 'message-square'),
        keywords: ['任务 work', work.title, work.workspace, sourceLabel].filter(Boolean).join(' '),
        run: () => navigate(path)
      }
    }),
    ...(Array.isArray(messages) ? messages : []).map((item) => {
      const excerpt = String(item.snippet || '')
        .replace(/\s+/g, ' ')
        .trim()
      return {
        id: `message:${item.sessionId}`,
        group: 'message',
        categoryLabel: '消息',
        title: excerpt.slice(0, 80) || item.title || t('会话消息'),
        subtitle: [item.title, item.workspace].filter(Boolean).join(' · '),
        icon: iconSvg('message-square'),
        keywords: ['消息 message chat', item.title, item.workspace, item.snippet].filter(Boolean).join(' '),
        run: () =>
          navigate(
            trimmedQuery
              ? `/chat?session=${encodeURIComponent(item.sessionId)}&search=${encodeURIComponent(trimmedQuery)}`
              : `/chat?session=${encodeURIComponent(item.sessionId)}`
          )
      }
    }),
    ...(Array.isArray(outputs) ? outputs : []).map((output) => ({
      id: `output:${output.id}`,
      group: 'output',
      categoryLabel: '成果',
      title: output.title || t('未命名产物'),
      subtitle: [
        t('运行产物'),
        t(
          output.status === 'completed'
            ? '已完成'
            : output.status === 'failed'
              ? '失败'
              : output.status === 'cancelled'
                ? '已取消'
                : ''
        ),
        output.workspace
      ]
        .filter(Boolean)
        .join(' · '),
      icon: iconSvg('archive'),
      keywords: ['成果 运行产物 output', output.title, output.excerpt, output.workspace].filter(Boolean).join(' '),
      run: () => openWorkOutput(output.id)
    })),
    ...(Array.isArray(snippets) ? snippets : []).map((snippet) => {
      const kindLabel = SNIPPET_KIND_LABELS[snippet.kind] || '片段'
      const preview = String(snippet.text || '')
        .replace(/\s+/g, ' ')
        .trim()
      return {
        id: `snippet:${snippet.kind}:${snippet.id}`,
        group: 'snippet',
        categoryLabel: '片段',
        title: snippet.title || preview.slice(0, 60) || t('片段'),
        subtitle: `${t(kindLabel)} · ${preview.slice(0, 80)}`,
        icon: iconSvg(snippet.kind === 'staging' ? 'archive' : 'bookmark'),
        keywords: ['片段 snippet', kindLabel, snippet.title, snippet.text].filter(Boolean).join(' '),
        run: () => copyResourceText(snippet.text)
      }
    }),
    ...(Array.isArray(notifications) ? notifications : []).map((notification) => ({
      id: `notification:${notification.id}`,
      group: 'notification',
      categoryLabel: '通知',
      title: notification.title || String(notification.body || '').slice(0, 60) || t('通知'),
      subtitle: String(notification.body || '')
        .replace(/\s+/g, ' ')
        .slice(0, 100),
      icon: iconSvg('bell'),
      keywords: ['通知 notification', notification.kind, notification.title, notification.body]
        .filter(Boolean)
        .join(' '),
      run: () => {
        if (notification.target === UPDATE_NOTIFICATION_TARGET) openUpdateCenter()
        else if (notification.target) navigate(notification.target)
        else showInfo(notification.body || notification.title || t('通知'))
      }
    })),
    ...(Array.isArray(dbSnippets) ? dbSnippets : []).map((snippet) => ({
      id: `sql-snippet:${snippet.id}`,
      group: 'resource',
      categoryLabel: 'SQL 收藏',
      title: snippet.name || snippet.sql.slice(0, 60),
      subtitle: snippet.folder || 'SQL 片段',
      icon: iconSvg('bookmark'),
      keywords: ['sql 收藏 snippet', snippet.name, snippet.sql].filter(Boolean).join(' '),
      run: () => copyResourceText(snippet.sql)
    }))
  ]

  const settingsActions: SmartSearchAction[] = SETTINGS_TAB_ITEMS.map((tab) => ({
    id: `settings:${tab.id}`,
    group: 'settings',
    title: tab.label,
    subtitle: '跳转到设置中的对应分区',
    icon: SETTINGS_ICON,
    keywords: [tab.keywords, `设置 settings ${tab.id}`].filter(Boolean).join(' '),
    run: () => navigate({ path: SETTINGS_PATH, query: { tab: tab.id } })
  }))

  if (trimmedQuery.length >= 2) {
    settingsActions.push({
      id: `settings:search:${trimmedQuery}`,
      group: 'settings',
      title: t('在设置中搜索「{q}」', { q: trimmedQuery }),
      subtitle: '定位到具体设置项',
      icon: SETTINGS_ICON,
      keywords: `设置 settings 搜索 search ${trimmedQuery}`,
      fallback: true,
      run: () => navigate({ path: SETTINGS_PATH, query: { q: trimmedQuery } })
    })
  }

  const commands = [
    {
      id: 'command:check-updates',
      group: 'command',
      title: '检查更新',
      subtitle: '检查并安装应用更新',
      icon: UPDATE_ICON,
      keywords: 'update upgrade version',
      risk: 'write',
      confirmHint: '将打开更新中心并检查应用更新',
      run: () => openUpdateCenter()
    },
    {
      id: 'command:work-overview',
      group: 'command',
      title: '打开任务总览',
      subtitle: 'AI 会话 / 计划任务 / 自动化',
      icon: iconSvg('layers'),
      keywords: 'work task overview 任务 总览 计划任务 自动化',
      run: () => openWorkOverview()
    },
    ...THEME_CHOICES.map((choice) => ({
      id: `command:theme-${choice.id}`,
      group: 'command',
      categoryLabel: '外观',
      title: `切换到${choice.label}主题`,
      subtitle: '主题',
      icon: iconSvg(choice.icon),
      keywords: choice.keywords,
      risk: 'write',
      confirmHint: '将立即切换外观主题并保存到配置',
      run: () => applyTheme(choice.id, choice.label)
    })),
    {
      id: 'command:font-size-up',
      group: 'command',
      categoryLabel: '外观',
      title: '放大界面字号',
      subtitle: '字号',
      icon: iconSvg('plus'),
      keywords: 'font size larger 字号 放大',
      risk: 'write',
      confirmHint: '将调整界面字号并保存到配置',
      run: () => stepFontSize(1)
    },
    {
      id: 'command:font-size-down',
      group: 'command',
      categoryLabel: '外观',
      title: '缩小界面字号',
      subtitle: '字号',
      icon: iconSvg('minus'),
      keywords: 'font size smaller 字号 缩小',
      risk: 'write',
      confirmHint: '将调整界面字号并保存到配置',
      run: () => stepFontSize(-1)
    },
    ...THEME_STYLE_CHOICES.map((choice) => ({
      id: `command:theme-style-${choice.id}`,
      group: 'command',
      categoryLabel: '外观',
      title: `切换到${choice.label}主题风格`,
      subtitle: '主题风格',
      icon: iconSvg('layers'),
      keywords: choice.keywords,
      risk: 'write',
      confirmHint: '将立即切换主题风格并保存到配置',
      run: () => applyThemeStyle(choice.id, choice.label)
    })),
    ...LOCALE_OPTIONS.map((option) => ({
      id: `command:language-${option.value}`,
      group: 'command',
      categoryLabel: '语言',
      title: `切换界面语言为${option.label}`,
      subtitle: '语言',
      icon: iconSvg('globe'),
      keywords: `language locale i18n 语言 ${option.label} ${option.value}`,
      risk: 'write',
      confirmHint: '将切换界面语言并保存到配置',
      run: () => applyLanguage(option.value, option.label)
    })),
    {
      id: 'command:clipboard-pause',
      group: 'command',
      categoryLabel: '剪贴板',
      title: '暂停或恢复剪贴板记录',
      subtitle: '剪贴板',
      icon: iconSvg('pause'),
      keywords: 'clipboard pause resume 剪贴板 暂停 恢复',
      risk: 'write',
      confirmHint: '将暂停或恢复剪贴板历史记录',
      run: () => toggleClipboardPause()
    }
  ]

  const pluginActions = (Array.isArray(pluginCommands) ? pluginCommands : []).map((command) => ({
    id: `plugin:${command.plugin}:${command.id}`,
    group: 'plugin',
    title: command.title,
    subtitle: command.subtitle,
    icon: PLUGIN_ICON,
    keywords: `插件 plugin ${command.plugin} ${command.keywords || ''}`,
    risk: command.action === 'run' ? 'destructive' : command.action === 'send' ? 'write' : 'read',
    confirmHint:
      command.action === 'run'
        ? '将在沙箱中执行插件动作，可能访问外部内容或写入文件'
        : command.action === 'send'
          ? '将把文本发送到目标工具页面'
          : undefined,
    run: () => {
      if (command.action === 'run') {
        runPluginSandbox(command)
        return
      }
      if (command.action === 'panel') {
        openPluginPanel(command.plugin, command.panel)
        return
      }
      if (command.action === 'settings') {
        openSettings(command.target)
        return
      }
      if (command.action === 'send') {
        sendText?.({ kind: 'text', text: command.text, title: command.title }, command.target)
        return
      }
      const tool = getVisibleTools(disabledModules).find((item) => item.path === command.target)
      if (tool) addRecent?.(tool)
      if (command.target === SETTINGS_PATH) openSettings()
      else navigate(command.target)
    }
  }))

  return [...toolActions, ...splitActions, ...resourceActions, ...settingsActions, ...commands, ...pluginActions]
}
