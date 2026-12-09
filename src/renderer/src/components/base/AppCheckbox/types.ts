export interface AppCheckboxProps {
  modelValue?: boolean | any[]
  value?: string | number | boolean | Record<string, any>
  indeterminate?: boolean
}

export interface AppCheckboxEmits {
  'update:modelValue': any[]
}
