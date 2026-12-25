import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { describe, expect, it } from 'vitest'
import {
  TOOL_METADATA,
  TOOL_METADATA_LIST,
  getToolMetadata,
  isToolLocalCompatible,
  isToolMcpExposed,
  isToolPreviewable
} from './toolMetadata'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

describe('tool metadata registry', () => {
  it('covers every built-in skill directory exactly once', () => {
    const builtinDir = path.join(root, 'src/main/skills/builtin')
    const skillNames = fs
      .readdirSync(builtinDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && fs.existsSync(path.join(builtinDir, entry.name, 'skill.json')))
      .map((entry) => entry.name)
      .sort()
    expect(Object.keys(TOOL_METADATA).sort()).toEqual(skillNames)
  })

  it('declares consistent metadata for every tool', () => {
    const names = new Set<string>()
    for (const tool of TOOL_METADATA_LIST) {
      expect(names.has(tool.name)).toBe(false)
      names.add(tool.name)
      expect(getToolMetadata(tool.name)).toBe(tool)
      expect(typeof tool.local).toBe('boolean')
      expect(typeof tool.preview).toBe('boolean')
      expect(typeof tool.mcp).toBe('boolean')
      expect(['read', 'write', 'destructive', 'dynamic']).toContain(tool.risk)
      expect(['file', 'wildcard']).toContain(tool.scope)
    }
  })

  it('derives preview, local policy and MCP exposure from metadata', () => {
    expect(isToolPreviewable('file-ops')).toBe(true)
    expect(isToolPreviewable('word')).toBe(false)
    expect(isToolPreviewable('unknown-skill')).toBe(false)
    expect(isToolLocalCompatible('toolbox')).toBe(true)
    expect(isToolLocalCompatible('web-fetch')).toBe(false)
    expect(isToolMcpExposed('db-query')).toBe(true)
    expect(getToolMetadata('unknown-skill')).toBeNull()
  })
})
