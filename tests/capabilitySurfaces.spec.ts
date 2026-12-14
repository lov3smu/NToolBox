import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { CAPABILITIES } from '../src/shared/capabilities'
import { tools as navTools } from '../src/shared/navTools'
import { MCP_SERVER_TOOL_NAMES } from '../src/shared/mcpServer'

const root = process.cwd()

function readSkillManifest(name: string) {
  const file = path.join(root, 'src', 'main', 'skills', 'builtin', name, 'skill.json')
  return JSON.parse(fs.readFileSync(file, 'utf8'))
}

describe('capability surface bindings', () => {
  it('binds every capability to existing pages with matching menu groups', () => {
    for (const capability of CAPABILITIES) {
      const page = capability.surfaces.page
      if (!page) continue
      const tool = navTools.find((entry) => entry.path === page.path)
      expect(tool, `${capability.id} page ${page.path}`).toBeTruthy()
      expect(tool.menuGroup, `${capability.id} page group`).toBe(capability.group)
    }
  })

  it('binds every skill action to an existing skill manifest', () => {
    for (const capability of CAPABILITIES) {
      const skill = capability.surfaces.skill
      if (!skill) continue
      const manifest = readSkillManifest(skill.name)
      expect(manifest.name, `${capability.id} skill`).toBe(skill.name)
      if (!skill.action) continue
      const actions = manifest.parameters?.properties?.action?.enum
      expect(Array.isArray(actions), `${capability.id} skill action enum`).toBe(true)
      expect(actions, `${capability.id} skill action ${skill.action}`).toContain(skill.action)
    }
  })

  it('binds MCP surfaces to existing local MCP tools', () => {
    for (const capability of CAPABILITIES) {
      const mcp = capability.surfaces.mcp
      if (!mcp) continue
      expect(MCP_SERVER_TOOL_NAMES, `${capability.id} MCP tool ${mcp.tool}`).toContain(mcp.tool)
    }
  })
})
