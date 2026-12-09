export interface ModalLayerProps {
  visible?: boolean
  closeOnEsc?: boolean
  closeOnOutside?: boolean
  dialogSelector?: string
  inline?: boolean
}

export interface ModalLayerEmits {
  close: any[]
}
