export interface SendToMenuProps {
  size?: string
  visible?: boolean
  x?: number
  y?: number
  resource?: Record<string, any>
  excludePath?: string
}

export interface SendToMenuEmits {
  close: any[]
  sent: any[]
}
