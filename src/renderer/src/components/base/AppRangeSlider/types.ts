export interface AppRangeSliderProps {
  modelValue?: number | string
  min?: number | string
  max?: number | string
  step?: number | string
}

export interface AppRangeSliderEmits {
  'update:modelValue': any[]
}
