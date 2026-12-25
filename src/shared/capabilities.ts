import { toolModuleManifests } from './toolModules/index.js'

// 能力清单：只描述“有什么能力、从哪里进入、风险如何”，不承载执行逻辑。
// AI 技能、CLI 与 MCP 仍复用内置技能执行器；本清单负责阻止入口与元数据漂移。
export type CapabilityRisk = 'read' | 'write' | 'external' | 'destructive'

export type CapabilitySurfaces = {
  page?: { path: string }
  skill?: { name: string; action?: string }
  cli?: { command: string; usage?: string }
  mcp?: { tool: string }
}

export type CapabilityDescriptor = {
  id: string
  moduleId?: string
  order?: number
  title: string
  description: string
  group: string
  risk: CapabilityRisk
  surfaces: CapabilitySurfaces
}

export const CAPABILITY_RISKS: readonly CapabilityRisk[] = Object.freeze(['read', 'write', 'external', 'destructive'])

export const CAPABILITIES: readonly CapabilityDescriptor[] = Object.freeze(
  toolModuleManifests
    .flatMap((module) =>
      (module.capabilities || []).map((capability) => ({
        ...capability,
        moduleId: module.id
      }))
    )
    .sort((left, right) => (left.order || 0) - (right.order || 0))
    .map((capability) =>
      Object.freeze({
        ...capability,
        surfaces: Object.freeze({
          ...capability.surfaces,
          page: capability.surfaces.page ? Object.freeze({ ...capability.surfaces.page }) : undefined,
          skill: capability.surfaces.skill ? Object.freeze({ ...capability.surfaces.skill }) : undefined,
          cli: capability.surfaces.cli ? Object.freeze({ ...capability.surfaces.cli }) : undefined,
          mcp: capability.surfaces.mcp ? Object.freeze({ ...capability.surfaces.mcp }) : undefined
        })
      })
    )
)

const CAPABILITY_BY_ID = new Map<string, CapabilityDescriptor>(
  CAPABILITIES.map((capability) => [capability.id, capability])
)
const CAPABILITY_BY_CLI = new Map<string, CapabilityDescriptor>(
  CAPABILITIES.flatMap((capability) =>
    capability.surfaces.cli ? [[capability.surfaces.cli.command, capability] as const] : []
  )
)

function capabilityEnabled(capability: CapabilityDescriptor, disabledModules: readonly string[] = []) {
  if (!capability.moduleId) return true
  return !(Array.isArray(disabledModules) ? disabledModules : []).includes(capability.moduleId)
}

export function listCapabilities(disabledModules: readonly string[] = []): readonly CapabilityDescriptor[] {
  return CAPABILITIES.filter((capability) => capabilityEnabled(capability, disabledModules))
}

export function getCapability(id: string, disabledModules: readonly string[] = []): CapabilityDescriptor | null {
  const capability = CAPABILITY_BY_ID.get(String(id || '')) || null
  return capability && capabilityEnabled(capability, disabledModules) ? capability : null
}

export function getCapabilityByCliCommand(
  command: string,
  disabledModules: readonly string[] = []
): CapabilityDescriptor | null {
  const capability = CAPABILITY_BY_CLI.get(String(command || '').trim()) || null
  return capability && capabilityEnabled(capability, disabledModules) ? capability : null
}

export function isCapabilityRisk(value: unknown): value is CapabilityRisk {
  return CAPABILITY_RISKS.includes(value as CapabilityRisk)
}

export function getCapabilityMcpMetadata(toolName, skillName = '', disabledModules: readonly string[] = []) {
  const tool = String(toolName || '')
  const skill = String(skillName || '')
  return CAPABILITIES.filter((capability) => {
    if (!capabilityEnabled(capability, disabledModules)) return false
    if (capability.surfaces.mcp?.tool !== tool) return false
    if (skill && capability.surfaces.skill?.name && capability.surfaces.skill.name !== skill) return false
    return true
  }).map((capability) => ({
    id: capability.id,
    title: capability.title,
    description: capability.description,
    risk: capability.risk
  }))
}
