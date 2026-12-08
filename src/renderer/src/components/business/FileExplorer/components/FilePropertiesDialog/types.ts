export interface FilePropertiesDialogProps {
  visible?: boolean
  info?: Record<string, any>
  x?: number
  y?: number
  size?: string
}

export interface FilePropertiesDialogEmits {
  close: any[]
}
