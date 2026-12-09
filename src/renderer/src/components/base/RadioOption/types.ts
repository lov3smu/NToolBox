export interface RadioOptionProps {
  modelValue?: string | number | boolean
  value: string | number | boolean
  name?: string
  variant?: string
  size?: string
  disabled?: boolean
}

export interface RadioOptionEmits {
  'update:modelValue': any[]
  change: any[]
}
