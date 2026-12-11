export interface AppAutocompleteProps {
  modelValue?: string | number
  options?: readonly any[]
  placeholder?: string
  size?: string
  disabled?: boolean
  invalid?: boolean
}

export interface AppAutocompleteEmits {
  'update:modelValue': any[]
  change: any[]
}
