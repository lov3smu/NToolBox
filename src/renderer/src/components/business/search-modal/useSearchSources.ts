import { ref } from 'vue'
import {
  chatSessionSummaries,
  clipboardHistory,
  dbToolsState,
  getConfig,
  imageHostState,
  mdListRecents,
  notificationsList,
  pluginsList,
  userSnippetsLoad
} from '@/api'
import { t } from '@/i18n'
import { HTTP_HISTORY_KEY, HTTP_HISTORY_LIMIT } from '@shared/httpClient'
import { BUILTIN_TEMPLATES, collectPluginTemplates } from '@shared/templates'
import { normalizeRecipes } from '@shared/recipes'
import { getRecentActions } from '@/utils/recentActions'

// 可搜索资源域：插件命令与模板、连接、HTTP / 图床 / 剪贴板历史、最近文档、片段、会话与通知
export function useSearchSources({ recentList }) {
  const pluginCommands = ref<any[]>([])
  const resourceData = ref({
    templates: [],
    connections: [],
    httpHistory: [],
    imageHostHistory: [],
    clipboardEntries: [],
    recentDocs: [],
    dbSnippets: [],
    recipes: [],
    sessions: [],
    snippets: [],
    notifications: []
  })

  function collectCommandEntries(plugins) {
    const commands: any[] = []
    for (const plugin of Array.isArray(plugins) ? plugins : []) {
      if (plugin?.enabled === false) continue
      for (const command of Array.isArray(plugin?.commands) ? plugin.commands : []) {
        commands.push({ ...command, plugin: plugin.name })
      }
      for (const action of Array.isArray(plugin?.sandbox?.actions) ? plugin.sandbox.actions : []) {
        commands.push({
          id: `sandbox-${action.id}`,
          title: action.title,
          subtitle: t('插件沙箱'),
          keywords: `沙箱 sandbox ${action.description || ''}`,
          action: 'run',
          target: action.id,
          plugin: plugin.name
        })
      }
    }
    return commands
  }

  function loadHttpHistory() {
    try {
      const parsed = JSON.parse(localStorage.getItem(HTTP_HISTORY_KEY) || '[]')
      if (!Array.isArray(parsed)) return []
      return parsed
        .filter((entry) => entry && typeof entry.url === 'string' && typeof entry.method === 'string')
        .slice(0, HTTP_HISTORY_LIMIT)
    } catch {
      return []
    }
  }

  async function loadConfigSources() {
    try {
      const config = await getConfig()
      const connections = Array.isArray(config?.database?.connections) ? config.database.connections : []
      return {
        connections: connections.map((conn) => ({
          name: conn?.name,
          engine: conn?.engine,
          host: conn?.host,
          port: conn?.port,
          database: conn?.database,
          group: conn?.group
        })),
        recipes: normalizeRecipes(config?.recipes)
      }
    } catch {
      return { connections: [], recipes: [] }
    }
  }

  async function loadRecentSessions() {
    try {
      const result = await chatSessionSummaries({ limit: 12 })
      return Array.isArray(result?.items) ? result.items : []
    } catch {
      return []
    }
  }

  async function loadImageHostHistory() {
    try {
      const state = await imageHostState({ offset: 0 })
      return Array.isArray(state?.history?.items) ? state.history.items : []
    } catch {
      return []
    }
  }

  async function loadClipboardEntries() {
    try {
      const state = await clipboardHistory()
      return Array.isArray(state?.entries) ? state.entries : []
    } catch {
      return []
    }
  }

  async function loadRecentDocs() {
    try {
      const list = await mdListRecents()
      return Array.isArray(list?.recents) ? list.recents : []
    } catch {
      return []
    }
  }

  async function loadDbSnippets() {
    try {
      const state = await dbToolsState({})
      return Array.isArray(state?.snippets) ? state.snippets : []
    } catch {
      return []
    }
  }

  async function loadUserSnippetEntries() {
    try {
      const [staging, clipboard] = await Promise.all([
        userSnippetsLoad('staging'),
        userSnippetsLoad('clipboard-snippet')
      ])
      return [
        ...(Array.isArray(staging?.items) ? staging.items.map((item) => ({ ...item, kind: 'staging' })) : []),
        ...(Array.isArray(clipboard?.items)
          ? clipboard.items.map((item) => ({ ...item, kind: 'clipboard-snippet' }))
          : [])
      ]
    } catch {
      return []
    }
  }

  async function loadNotificationEntries() {
    try {
      const result = await notificationsList({ limit: 100 })
      return Array.isArray(result?.items) ? result.items : []
    } catch {
      return []
    }
  }

  async function refreshCommandSources() {
    const list = await pluginsList()
    const plugins = Array.isArray(list) ? list : []
    pluginCommands.value = collectCommandEntries(plugins)
    const [
      configSources,
      imageHostHistory,
      clipboardEntries,
      recentDocs,
      dbSnippets,
      sessions,
      snippets,
      notifications
    ] = await Promise.all([
      loadConfigSources(),
      loadImageHostHistory(),
      loadClipboardEntries(),
      loadRecentDocs(),
      loadDbSnippets(),
      loadRecentSessions(),
      loadUserSnippetEntries(),
      loadNotificationEntries()
    ])
    resourceData.value = {
      templates: [...BUILTIN_TEMPLATES, ...collectPluginTemplates(plugins)],
      connections: configSources.connections,
      recipes: configSources.recipes,
      httpHistory: loadHttpHistory(),
      imageHostHistory,
      clipboardEntries,
      recentDocs,
      dbSnippets,
      sessions,
      snippets,
      notifications
    }
    recentList.value = getRecentActions()
  }

  return {
    pluginCommands,
    resourceData,
    refreshCommandSources
  }
}
