import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

import { createPluginScaffold } from '../../bin/ntb-plugin-init.mjs'
import { normalizePluginManifest } from './pluginBundle'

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
    expect(normalized.manifest.apiVersion).toBe(4)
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

  it('仓库内置的只读面板示例插件可通过校验', () => {
    const file = path.resolve(__dirname, '../../resources/plugin-samples/readonly-panel/plugin.json')
    const manifest = JSON.parse(fs.readFileSync(file, 'utf8'))
    const normalized = normalizePluginManifest(manifest)
    expect(normalized.error).toBeUndefined()
    expect(normalized.manifest.permissions).toEqual(['panels'])
    expect(normalized.manifest.panels).toHaveLength(1)
    expect(normalized.manifest.panels[0]).toMatchObject({ id: 'team-guide', format: 'markdown' })
  })

  it('仓库内置的图片 Provider 示例插件可通过校验', () => {
    const file = path.resolve(__dirname, '../../resources/plugin-samples/image-host-provider/plugin.json')
    const manifest = JSON.parse(fs.readFileSync(file, 'utf8'))
    const normalized = normalizePluginManifest(manifest)
    expect(normalized.error).toBeUndefined()
    expect(normalized.manifest.permissions).toEqual(['providers'])
    expect(normalized.manifest.providers).toHaveLength(1)
    expect(normalized.manifest.providers[0]).toMatchObject({
      id: 'zerozero',
      kind: 'image-host',
      url: 'https://0x0.st',
      field: 'file'
    })
  })

  it('仓库内置的只读模块示例插件可通过校验', () => {
    const file = path.resolve(__dirname, '../../resources/plugin-samples/readonly-module/plugin.json')
    const manifest = JSON.parse(fs.readFileSync(file, 'utf8'))
    const normalized = normalizePluginManifest(manifest)
    expect(normalized.error).toBeUndefined()
    expect(normalized.manifest.apiVersion).toBe(3)
    expect(normalized.manifest.permissions).toEqual(['panels', 'modules'])
    expect(normalized.manifest.modules).toHaveLength(1)
    expect(normalized.manifest.modules[0]).toMatchObject({
      id: 'team-guide',
      panelId: 'team-guide'
    })
  })

  it('仓库内置的交互模块示例插件可通过校验', () => {
    const file = path.resolve(__dirname, '../../resources/plugin-samples/interactive-module/plugin.json')
    const manifest = JSON.parse(fs.readFileSync(file, 'utf8'))
    const normalized = normalizePluginManifest(manifest)
    expect(normalized.error).toBeUndefined()
    expect(normalized.manifest.apiVersion).toBe(4)
    expect(normalized.manifest.permissions).toEqual(['modules', 'ui', 'sandbox'])
    const nodes = []
    const walk = (items) => {
      for (const node of items || []) {
        nodes.push(node)
        if (node.type === 'section') walk(node.nodes)
        if (node.type === 'columns') {
          for (const column of node.columns) walk(column)
        }
        if (node.type === 'steps') {
          for (const step of node.steps) walk(step.nodes)
        }
      }
    }
    walk(normalized.manifest.modules[0].ui)
    expect(nodes.some((node) => node.type === 'section')).toBe(true)
    expect(nodes.some((node) => node.type === 'columns')).toBe(true)
    expect(nodes.some((node) => node.type === 'steps')).toBe(true)
    expect(nodes.some((node) => node.type === 'divider')).toBe(true)
    expect(nodes.find((node) => node.type === 'input')).toMatchObject({ minLength: 2, maxLength: 500 })
    expect(nodes.find((node) => node.type === 'button' && node.label === '复制内容')).toMatchObject({
      disabledWhen: { input: 'note', op: 'isEmpty' },
      action: { type: 'copy', text: '{{note}}' }
    })
    expect(nodes.find((node) => node.type === 'button' && node.label === '转大写')).toMatchObject({
      resultFormat: 'markdown',
      action: {
        type: 'sandbox',
        actionId: 'upper',
        text: '{{note}}'
      }
    })
    expect(nodes.find((node) => node.type === 'input' && node.id === 'email')).toMatchObject({ format: 'email' })
    expect(nodes.find((node) => node.type === 'input' && node.id === 'advanced')?.when).toEqual({
      all: [
        { input: 'showadvanced', op: 'equals', value: true },
        { input: 'count', op: 'greaterThan', value: 1 }
      ]
    })
    expect(nodes.find((node) => node.type === 'button' && node.label === '重置')?.action).toEqual({ type: 'reset' })
  })

  it('仓库内置的沙箱 HTML 模块示例插件可通过校验', () => {
    const file = path.resolve(__dirname, '../../resources/plugin-samples/sandboxed-html-module/plugin.json')
    const manifest = JSON.parse(fs.readFileSync(file, 'utf8'))
    const normalized = normalizePluginManifest(manifest)
    expect(normalized.error).toBeUndefined()
    expect(normalized.manifest.apiVersion).toBe(4)
    expect(normalized.manifest.permissions).toEqual(['modules', 'ui', 'html'])
    const htmlNode = normalized.manifest.modules[0].ui.find((node) => node.type === 'html')
    expect(htmlNode).toMatchObject({ type: 'html', height: 130, title: '沙箱卡片预览' })
    expect(htmlNode.html).toContain('Hello from plugin HTML')
  })
})
