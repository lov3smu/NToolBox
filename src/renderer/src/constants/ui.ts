export const COMPONENT_SIZES = ['xl', 'lg', 'md', 'sm', 'xs'] as const

export type ComponentSize = (typeof COMPONENT_SIZES)[number]

export const DEFAULT_COMPONENT_SIZE: ComponentSize = 'md'

export const COMPONENT_ICON_SIZES: Record<ComponentSize, number> = {
  xl: 20,
  lg: 20,
  md: 16,
  sm: 16,
  xs: 14
}

export const COMPONENT_ICON_SIZES_COMPACT: Record<ComponentSize, number> = {
  xl: 18,
  lg: 16,
  md: 14,
  sm: 14,
  xs: 12
}

export function normalizeComponentSize(value?: string | null): ComponentSize {
  return COMPONENT_SIZES.includes(value as ComponentSize) ? (value as ComponentSize) : DEFAULT_COMPONENT_SIZE
}
