export interface PasswordGeneratorDialogProps {
  visible?: boolean
  allowApply?: boolean
}

export interface PasswordGeneratorDialogEmits {
  close: any[]
  apply: any[]
  copied: any[]
  'copy-failed': any[]
}
