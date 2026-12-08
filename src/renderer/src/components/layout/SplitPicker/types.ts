export interface SplitPickerProps {
  size?: string
  currentPath?: string
  secondaryPath?: string
}

export interface SplitPickerEmits {
  'open-split': [path: string]
  'close-split': []
}
