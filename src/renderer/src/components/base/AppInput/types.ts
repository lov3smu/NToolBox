export interface AppInputProps {
  modelValue?: string | number
  value?: string | number
  modelModifiers?: Record<string, any>
  size?: string
  invalid?: boolean
  prefixIcon?: string
  suffixIcon?: string
  clearable?: boolean
  plain?: boolean
  mono?: boolean
  align?: string
  fieldClass?: string
}

export interface AppInputEmits {
  'update:modelValue': any[]
  clear: any[]
}
