import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

import { createPluginScaffold } from '../bin/ntb-plugin-init.mjs'
import { normalizePluginManifest } from '../src/shared/pluginBundle.js'

const created = []

function tempDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ntb-plugin-'))
  created.push(dir)
  return dir
}

afterEach(() => {
  while (created.length) {
    fs.rmSync(created.pop(), { recursive: true, force: true })
  }
})

describe('插件脚手架', () => {
  it('生成可通过校验的 plugin.json 与 README', () => {
    const dir = path.join(tempDir(), 'demo-plugin')
    const result = createPluginScaffold(dir)

    expect(result.name).toBe('demo-plugin')
    const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'plugin.json'), 'utf8'))
    const normalized = normalizePluginManifest(manifest)
    expect(normalized.error).toBeUndefined()
    expect(normalized.manifest.name).toBe('demo-plugin')
    expect(normalized.manifest.apiVersion).toBe(1)
    expect(normalized.manifest.permissions).toEqual(['commands'])
    expect(normalized.manifest.commands[0]).toMatchObject({ action: 'navigate', target: '/json-parser' })
    expect(fs.existsSync(path.join(dir, 'README.md'))).toBe(true)
  })

  it('拒绝非法插件名', () => {
    expect(() => createPluginScaffold(tempDir(), { name: 'Demo Plugin!' })).toThrow(/插件名/)
  })

  it('默认不覆盖已有 plugin.json，--force 时覆盖', () => {
    const dir = path.join(tempDir(), 'demo-plugin')
    createPluginScaffold(dir)
    expect(() => createPluginScaffold(dir)).toThrow(/已存在 plugin.json/)

    const result = createPluginScaffold(dir, { force: true })
    expect(result.files).toContain(path.join(dir, 'plugin.json'))
  })
})
