import { computed, ref } from 'vue'
import {
  pluginsCheckUpdates,
  pluginsOpenDirectory,
  pluginsRollback,
  pluginsSetEnabled,
  pluginsUninstall,
  pluginsUpdate
} from '@/ipc'
import { openPluginPanel, useToast } from '@/composables'
import { t } from '@/i18n'

// 插件域：插件列表、更新检查/更新/回滚、启停、卸载与状态徽标
export function useExtensionPlugins({ busyName, search, reload }) {
  const { showSuccess, showError } = useToast()

  const plugins = ref<any[]>([])
  const pluginUpdates = ref<Record<string, any>>({})
  const pendingPlugin = ref(null)
  const pluginConfirmVisible = ref(false)
  const pluginConfirmMode = ref('uninstall')

  const pluginUpdateCount = computed(
    () => Object.values(pluginUpdates.value).filter((item) => item.status === 'update').length
  )

  const filteredPlugins = computed(() => {
    const keyword = search.value.trim().toLowerCase()
    if (!keyword) return plugins.value
    return plugins.value.filter((plugin) =>
      [
        plugin.name,
        plugin.description,
        plugin.author,
        ...(plugin.skills || []),
        ...(plugin.connectors || []),
        ...(plugin.panels || []).map((panel) => panel.title),
        ...(plugin.modules || []).map((module) => module.title),
        ...(plugin.modules || []).map((module) => module.keywords),
        ...(plugin.providers || []).map((provider) => provider.name),
        ...(plugin.sandbox?.actions || []).map((action) => action.title)
      ]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(keyword))
    )
  })

  const pluginConfirmMessage = computed(() => {
    if (!pendingPlugin.value) return ''
    if (pluginConfirmMode.value === 'rollback') {
      return t('确定将插件 {name} 回滚到上一个版本吗？当前版本会被替换，且备份会被移除。', {
        name: pendingPlugin.value.name
      })
    }
    const skillCount = pendingPlugin.value.skills?.length || 0
    const connectorCount = pendingPlugin.value.connectors?.length || 0
    return t('确定要卸载插件 {name} 吗？将同时移除随插件安装的 {skills} 个技能与 {connectors} 个连接器配置。', {
      name: pendingPlugin.value.name,
      skills: skillCount,
      connectors: connectorCount
    })
  })

  function isPluginEnabled(plugin) {
    return plugin.enabled !== false
  }

  function pluginUpdateInfo(plugin) {
    return pluginUpdates.value[plugin.name] || null
  }

  function canUpdatePlugin(plugin) {
    return pluginUpdateInfo(plugin)?.status === 'update'
  }

  // GitHub 归档按 HEAD 下载、本地目录以磁盘内容为准，两者只能手动覆盖重装
  function canReinstallPlugin(plugin) {
    const status = pluginUpdateInfo(plugin)?.status
    return status === 'preview' || status === 'local'
  }

  function pluginBadgeText(plugin) {
    if (!isPluginEnabled(plugin)) return t('已停用')
    if (canUpdatePlugin(plugin)) return t('可更新')
    return t('已安装')
  }

  function pluginBadgeTone(plugin) {
    if (!isPluginEnabled(plugin)) return 'warning'
    if (canUpdatePlugin(plugin)) return 'warning'
    return 'success'
  }

  async function openPluginDirectory() {
    const result = await pluginsOpenDirectory()
    if (result?.success === false) {
      showError(result.error || t('打开插件目录失败'))
    }
  }

  async function checkUpdates({ silent = false } = {}) {
    if (busyName.value) return
    busyName.value = 'plugin-updates'
    try {
      const result = await pluginsCheckUpdates({})
      if (!result?.success) {
        if (!silent) showError(result?.error || t('检查更新失败'))
        return
      }
      const next: Record<string, any> = {}
      for (const item of result.items || []) {
        if (item?.name) next[item.name] = item
      }
      pluginUpdates.value = next
      if (!silent) {
        const count = Object.values(next).filter((item) => item.status === 'update').length
        showSuccess(count ? t('发现 {count} 个可更新插件', { count }) : t('插件均为最新版本'))
      }
    } finally {
      busyName.value = ''
    }
  }

  async function togglePlugin(plugin) {
    if (busyName.value) return
    const next = !isPluginEnabled(plugin)
    busyName.value = `plugin-toggle:${plugin.name}`
    try {
      const result = await pluginsSetEnabled({ name: plugin.name, enabled: next })
      if (!result?.success) {
        showError(result?.error || t('保存失败：{error}', { error: t('配置保存失败') }))
        return
      }
      showSuccess(next ? t('已启用插件 {name}', { name: plugin.name }) : t('已停用插件 {name}', { name: plugin.name }))
      await reload()
    } finally {
      busyName.value = ''
    }
  }

  async function updatePluginEntry(plugin) {
    if (busyName.value) return
    busyName.value = `plugin-update:${plugin.name}`
    try {
      const result = await pluginsUpdate({ name: plugin.name })
      if (!result?.success) {
        showError(result?.error || t('更新插件失败'))
        return
      }
      showSuccess(
        result.reinstalled
          ? t('已重新安装插件 {name}', { name: plugin.name })
          : result.unchanged
            ? t('插件 {name} 已是最新版本', { name: plugin.name })
            : t('已更新插件 {name} 至 v{version}', { name: plugin.name, version: result.version || '' })
      )
      pluginUpdates.value = {
        ...pluginUpdates.value,
        [plugin.name]: { ...(pluginUpdates.value[plugin.name] || {}), status: 'latest', latestVersion: result.version }
      }
      await reload()
    } finally {
      busyName.value = ''
    }
  }

  async function rollbackPluginEntry(plugin) {
    if (busyName.value) return
    busyName.value = `plugin-rollback:${plugin.name}`
    try {
      const result = await pluginsRollback(plugin.name)
      if (!result?.success) {
        showError(result?.error || t('回滚插件失败'))
        return
      }
      showSuccess(
        t('已回滚插件 {name} 至 {version}', {
          name: plugin.name,
          version: result.version ? `v${result.version}` : t('旧版本')
        })
      )
      delete pluginUpdates.value[plugin.name]
      await reload()
    } finally {
      busyName.value = ''
    }
  }

  function requestPluginUninstall(plugin) {
    pendingPlugin.value = plugin
    pluginConfirmMode.value = 'uninstall'
    pluginConfirmVisible.value = true
  }

  function cancelPluginUninstall() {
    pendingPlugin.value = null
    pluginConfirmMode.value = 'uninstall'
    pluginConfirmVisible.value = false
  }

  function requestPluginRollback(plugin) {
    if (!plugin || busyName.value) return
    pendingPlugin.value = plugin
    pluginConfirmMode.value = 'rollback'
    pluginConfirmVisible.value = true
  }

  async function confirmPluginAction() {
    const plugin = pendingPlugin.value
    if (!plugin) return
    if (pluginConfirmMode.value === 'rollback') {
      await rollbackPluginEntry(plugin)
      pendingPlugin.value = null
      pluginConfirmMode.value = 'uninstall'
      pluginConfirmVisible.value = false
      return
    }
    await confirmPluginUninstall()
  }

  async function confirmPluginUninstall() {
    const plugin = pendingPlugin.value
    if (!plugin) return
    busyName.value = `plugin:${plugin.name}`
    try {
      const result = await pluginsUninstall(plugin.name)
      if (result?.success) {
        const failed = Array.isArray(result.failedSkills) ? result.failedSkills.length : 0
        showSuccess(
          failed
            ? t('已卸载插件 {name}，{count} 个技能需手动处理', { name: plugin.name, count: failed })
            : t('已卸载插件 {name}', { name: plugin.name })
        )
        await reload()
      } else {
        showError(result?.error || t('卸载插件失败'))
      }
    } finally {
      busyName.value = ''
      cancelPluginUninstall()
    }
  }

  function openPluginPanelEntry(plugin, panel) {
    openPluginPanel(plugin?.name || '', panel)
  }

  return {
    plugins,
    pluginUpdates,
    pluginUpdateCount,
    filteredPlugins,
    pluginConfirmVisible,
    pluginConfirmMessage,
    pluginConfirmMode,
    isPluginEnabled,
    pluginUpdateInfo,
    canUpdatePlugin,
    canReinstallPlugin,
    pluginBadgeText,
    pluginBadgeTone,
    openPluginDirectory,
    checkUpdates,
    togglePlugin,
    updatePluginEntry,
    rollbackPluginEntry,
    requestPluginRollback,
    confirmPluginAction,
    requestPluginUninstall,
    cancelPluginUninstall,
    confirmPluginUninstall,
    openPluginPanelEntry
  }
}
