import { ref } from 'vue'

// 全局只读插件面板：扩展管理、命令面板与搜索结果共用。
const visible = ref(false)
const panel = ref<any>(null)
const pluginName = ref('')

export function openPluginPanel(name, value) {
  if (!value) return
  panel.value = value
  pluginName.value = String(name || '')
  visible.value = true
}

export function closePluginPanel() {
  visible.value = false
  panel.value = null
  pluginName.value = ''
}

export function usePluginPanel() {
  return {
    pluginPanelVisible: visible,
    pluginPanel: panel,
    pluginPanelName: pluginName,
    openPluginPanel,
    closePluginPanel
  }
}
