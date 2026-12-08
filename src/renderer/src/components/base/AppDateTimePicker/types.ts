export type DateTimeMode = 'date' | 'time' | 'datetime'

export interface AppDateTimePickerProps {
  modelValue?: string
  mode?: DateTimeMode
  size?: string
  placeholder?: string
  min?: string
  max?: string
  minuteStep?: number
  seconds?: boolean
  secondStep?: number
  disabled?: boolean
  clearable?: boolean
  invalid?: boolean
}

export interface AppDateTimePickerEmits {
  'update:modelValue': [value: string]
  change: [value: string]
  clear: []
}
