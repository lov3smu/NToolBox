export interface TabBarProps {
  modelValue: string
  tabs: any[]
  size?: string
  ariaLabel?: string
}

export interface TabBarEmits {
  'update:modelValue': any[]
}
