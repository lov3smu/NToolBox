export interface CopyButtonProps {
  text?: string
  label?: string
  title?: string
  icon?: string
  variant?: string
  size?: string
  disabled?: boolean
  notify?: boolean
  successMessage?: string
  errorMessage?: string
}

export interface CopyButtonEmits {
  copied: any[]
  failed: any[]
}
