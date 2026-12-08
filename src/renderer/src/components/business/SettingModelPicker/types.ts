export interface SettingModelPickerProps {
  modelValue?: string
  options?: any[]
  placeholder?: string
  size?: string
  displayValue?: string
}

export interface SettingModelPickerEmits {
  'update:modelValue': any[]
  change: any[]
}
