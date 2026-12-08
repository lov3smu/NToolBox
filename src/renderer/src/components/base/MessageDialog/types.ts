export interface MessageDialogProps {
  visible?: boolean
  size?: string
  type?: string
  title?: string
  message?: string
  prompt?: boolean
  inputValue?: string
  placeholder?: string
}

export interface MessageDialogEmits {
  close: any[]
  confirm: any[]
  cancel: any[]
  'update:inputValue': any[]
}
