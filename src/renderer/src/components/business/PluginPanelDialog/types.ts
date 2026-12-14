export interface PluginPanelContribution {
  id?: string
  title?: string
  description?: string
  format?: string
  content?: string
}

export interface PluginPanelDialogProps {
  visible?: boolean
  panel?: PluginPanelContribution | null
  pluginName?: string
}

export interface PluginPanelDialogEmits {
  close: any[]
}
