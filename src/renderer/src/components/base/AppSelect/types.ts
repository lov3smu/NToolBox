export interface AppSelectProps {
  modelValue?: any
  options?: readonly any[]
  placeholder?: string
  size?: string
  disabled?: boolean
  block?: boolean
  invalid?: boolean
  searchable?: boolean | string
}

export interface AppSelectEmits {
  'update:modelValue': any[]
  change: any[]
}
