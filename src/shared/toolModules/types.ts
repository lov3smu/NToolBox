import type { CapabilityDescriptor } from '../capabilities.js'

export type ToolModuleManifest = {
  id: string
  path: string
  routeName: string
  name: string
  description: string
  keywords?: string
  icon: string
  menuGroup: string
  trayGroup?: string
  shortcutKey?: string
  accelerator?: string
  hidden?: boolean
  core?: boolean
  dependencies?: readonly string[]
  capabilities?: readonly CapabilityDescriptor[]
  skills?: readonly string[]
}
