export interface CopyButtonProps {
  text?: string
  label?: string
  title?: string
  icon?: string
  variant?: string
  size?: string
  disabled?: boolean
}

export interface CopyButtonEmits {
  copied: any[]
  failed: any[]
}
