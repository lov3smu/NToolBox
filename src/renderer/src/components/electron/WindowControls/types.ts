export interface WindowControlsProps {
  fullscreen?: boolean
}

export interface WindowControlsEmits {
  minimize: []
  maximize: []
  'exit-fullscreen': []
  close: []
}
