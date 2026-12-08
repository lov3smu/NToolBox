export interface AppTextareaProps {
  modelValue?: string | number
  value?: string | number
  modelModifiers?: Record<string, any>
  size?: string
  invalid?: boolean
  plain?: boolean
  mono?: boolean
  autoGrow?: boolean
}

export interface AppTextareaEmits {
  'update:modelValue': any[]
}
