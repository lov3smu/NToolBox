export interface PluginInstallDialogProps {
  visible?: boolean
  kind?: string
  size?: string
}

export interface PluginInstallDialogEmits {
  close: any[]
  installed: any[]
}
