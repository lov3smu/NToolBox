export interface ShortcutRecorderDialogProps {
  visible?: boolean
  name?: string
  accelerator?: string
  fallback?: string
  isMac?: boolean
  allowBareEnter?: boolean
}

export interface ShortcutRecorderDialogEmits {
  cancel: any[]
  save: any[]
}
