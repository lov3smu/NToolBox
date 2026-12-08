export interface InlineAiDialogProps {
  visible?: boolean
  text?: string
  context?: string
  applyLabel?: string
}

export interface InlineAiDialogEmits {
  apply: any[]
  close: any[]
}
