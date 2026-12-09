export interface SkillDetailDialogProps {
  visible?: boolean
  skill?: Record<string, any>
  badgeText?: string
  badgeTone?: string
}

export interface SkillDetailDialogEmits {
  close: any[]
}
