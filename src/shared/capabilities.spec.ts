import { describe, expect, it } from 'vitest'
import {
  CAPABILITIES,
  CAPABILITY_RISKS,
  getCapability,
  getCapabilityByCliCommand,
  getCapabilityMcpMetadata,
  isCapabilityRisk,
  listCapabilities
} from './capabilities'

describe('capabilities manifest', () => {
  it('keeps ids and CLI commands unique', () => {
    const ids = CAPABILITIES.map((capability) => capability.id)
    expect(new Set(ids).size).toBe(ids.length)
    const commands = CAPABILITIES.flatMap((capability) =>
      capability.surfaces.cli ? [capability.surfaces.cli.command] : []
    )
    expect(new Set(commands).size).toBe(commands.length)
  })

  it('declares every surface consistently', () => {
    for (const capability of CAPABILITIES) {
      expect(capability.title, capability.id).toBeTruthy()
      expect(capability.description, capability.id).toBeTruthy()
      expect(isCapabilityRisk(capability.risk), capability.id).toBe(true)
      expect(CAPABILITY_RISKS, capability.id).toContain(capability.risk)
      const surfaces = capability.surfaces
      if (surfaces.page) expect(surfaces.page.path, capability.id).toMatch(/^\//)
      if (surfaces.skill) {
        expect(surfaces.skill.name, capability.id).toBeTruthy()
        if (surfaces.skill.action) expect(surfaces.skill.action, capability.id).toBeTruthy()
      }
      if (surfaces.cli) expect(surfaces.cli.command, capability.id).toBeTruthy()
      if (surfaces.mcp) expect(surfaces.mcp.tool, capability.id).toMatch(/^ntb_/)
    }
  })

  it('resolves capabilities and CLI commands', () => {
    expect(listCapabilities()).toHaveLength(CAPABILITIES.length)
    expect(getCapability('codec')?.surfaces.skill).toEqual({ name: 'toolbox', action: 'codec' })
    expect(getCapability('missing')).toBeNull()
    expect(getCapabilityByCliCommand(' json ')?.id).toBe('json')
    expect(getCapabilityByCliCommand('unknown')).toBeNull()
  })

  it('derives CLI usage and MCP metadata from the manifest', () => {
    for (const capability of CAPABILITIES.filter((item) => item.surfaces.cli)) {
      expect(capability.surfaces.cli.usage, capability.id).toContain(capability.surfaces.cli.command)
    }
    expect(getCapabilityMcpMetadata('ntb_toolbox', 'toolbox').map((item) => item.id)).toEqual([
      'codec',
      'text',
      'regex',
      'diff',
      'json',
      'yaml',
      'jwt',
      'hash',
      'uuid',
      'color',
      'css'
    ])
    expect(getCapabilityMcpMetadata('ntb_timestamp', 'timestamp').map((item) => item.id)).toEqual(['timestamp'])
    expect(getCapabilityMcpMetadata('ntb_cron', 'cron')).toEqual([])
  })

  it('filters capabilities owned by disabled modules', () => {
    expect(listCapabilities(['codec']).some((capability) => capability.id === 'codec')).toBe(false)
    expect(getCapability('codec', ['codec'])).toBeNull()
    expect(getCapabilityByCliCommand('codec', ['codec'])).toBeNull()
    expect(
      getCapabilityMcpMetadata('ntb_toolbox', 'toolbox', ['codec']).map((capability) => capability.id)
    ).not.toContain('codec')
  })
})
