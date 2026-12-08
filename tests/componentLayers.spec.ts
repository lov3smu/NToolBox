import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const rendererRoot = path.join(root, 'src/renderer/src')
const componentsRoot = path.join(rendererRoot, 'components')
const LAYERS = ['base', 'layout', 'business', 'electron']

// 分层依赖方向：高耦合层可以引用低耦合层，反向禁止（electron 能力由 layout/business 消费）
const ALLOWED_DEPENDENCIES = {
  base: [],
  layout: ['base', 'electron'],
  business: ['base', 'layout', 'electron'],
  electron: ['base']
}

function listFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) listFiles(full, out)
    else if (entry.name.endsWith('.vue')) out.push(full)
  }
  return out
}

function listTextFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) listTextFiles(full, out)
    else if (/\.(js|ts|vue)$/.test(entry.name)) out.push(full)
  }
  return out
}

function importsOf(source) {
  return [...source.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((match) => match[1])
}

const layerFiles = LAYERS.flatMap((layer) =>
  listFiles(path.join(componentsRoot, layer)).map((full) => ({
    layer,
    rel: path.relative(componentsRoot, full).split(path.sep).join('/'),
    full
  }))
)

describe('component layers', () => {
  it('keeps exactly the four declared layers and no loose components', () => {
    const dirs = fs
      .readdirSync(componentsRoot, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort()
    expect(dirs).toEqual([...LAYERS].sort())

    const loose = fs
      .readdirSync(componentsRoot, { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.endsWith('.vue'))
      .map((entry) => entry.name)
    expect(loose).toEqual([])
  })

  it('uses PascalCase file names', () => {
    const offenders = layerFiles
      .map((file) => file.rel)
      .filter((rel) => !/^[A-Z][A-Za-z0-9]*\.vue$/.test(path.basename(rel)))
    expect(offenders).toEqual([])
  })

  it('folderizes components with private styles, tests or mocks', () => {
    const offenders = []
    for (const layer of LAYERS) {
      const layerRoot = path.join(componentsRoot, layer)
      for (const entry of fs.readdirSync(layerRoot, { withFileTypes: true })) {
        if (!entry.isDirectory()) {
          if (entry.name.endsWith('.module.scss'))
            offenders.push(layer + '/' + entry.name + ': CSS Module 必须放进组件文件夹')
          continue
        }
        if (entry.name === 'Settings') continue
        const dir = path.join(layerRoot, entry.name)
        const files = fs.readdirSync(dir)
        const hasVue = files.some((file) => file.endsWith('.vue'))
        if (!hasVue) continue
        if (!files.includes(entry.name + '.vue')) offenders.push(layer + '/' + entry.name + ': 缺少同名入口')
        if (!files.includes('index.ts')) offenders.push(layer + '/' + entry.name + ': 缺少 index.ts')
        if (files.some((file) => file.endsWith('.module.scss')) && !files.includes('style.module.scss')) {
          offenders.push(layer + '/' + entry.name + ': CSS Module 必须命名为 style.module.scss')
        }
        if (layer === 'electron') {
          if (!files.includes('mock.ts')) offenders.push(layer + '/' + entry.name + ': electron 组件缺少 mock.ts')
          if (!files.some((file) => file.endsWith('.spec.ts')))
            offenders.push(layer + '/' + entry.name + ': electron 组件缺少 .spec.ts')
        }
      }
    }
    expect(offenders).toEqual([])
  })

  it('requires a colocated spec for every component', () => {
    const missing = []
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) walk(full)
        else if (full.endsWith('.vue')) {
          const dirName = path.dirname(full)
          const files = fs.readdirSync(dirName)
          if (!files.some((file) => file.endsWith('.spec.ts'))) missing.push(path.relative(root, full))
        }
      }
    }
    for (const layer of LAYERS) walk(path.join(componentsRoot, layer))
    expect(missing).toEqual([])
  })

  it('uses typed props and emits, not runtime declarations', () => {
    const offenders = []
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) walk(full)
        else if (full.endsWith('.vue')) {
          const source = fs.readFileSync(full, 'utf8')
          if (source.includes('defineProps({') || /defineEmits\(\[/.test(source))
            offenders.push(path.relative(root, full))
        }
      }
    }
    for (const layer of LAYERS) walk(path.join(componentsRoot, layer))
    expect(offenders).toEqual([])
  })

  it('respects the layer dependency direction', () => {
    const offenders = []

    for (const file of layerFiles) {
      const source = fs.readFileSync(file.full, 'utf8')
      for (const specifier of importsOf(source)) {
        if (specifier === '@/components') {
          offenders.push(`${file.rel}: 层内组件不得引用公共出口（循环依赖）`)
          continue
        }
        let target = ''
        if (specifier.startsWith('@/components/')) {
          target = specifier.split('/')[2]
        } else if (specifier.startsWith('.')) {
          const resolved = path.resolve(path.dirname(file.full), specifier)
          if (resolved.startsWith(componentsRoot)) target = path.relative(componentsRoot, resolved).split(path.sep)[0]
        }
        if (!target || target === file.layer) continue
        if (!ALLOWED_DEPENDENCIES[file.layer].includes(target)) {
          offenders.push(`${file.rel}: ${file.layer} 不得引用 ${target}（${specifier}）`)
        }
      }
    }
    expect(offenders).toEqual([])
  })

  it('keeps base layer free of IPC and routing knowledge', () => {
    const offenders = []
    for (const file of layerFiles.filter((entry) => entry.layer === 'base')) {
      const source = fs.readFileSync(file.full, 'utf8')
      for (const specifier of importsOf(source)) {
        if (specifier === '@/api' || specifier === 'vue-router' || specifier === '@/router') {
          offenders.push(`${file.rel}: ${specifier}`)
        }
      }
    }
    expect(offenders).toEqual([])
  })

  it('never touches window.electronAPI outside the ipc facade', () => {
    const offenders = []
    for (const full of listTextFiles(rendererRoot)) {
      if (path.relative(rendererRoot, full).split(path.sep).join('/') === 'ipc/index.ts') continue
      if (full.endsWith('.spec.ts')) continue
      if (/window\.electronAPI/.test(fs.readFileSync(full, 'utf8'))) {
        offenders.push(path.relative(root, full).split(path.sep).join('/'))
      }
    }
    expect(offenders).toEqual([])
  })

  it('exports only existing, uniquely named components from index.js', () => {
    const source = fs.readFileSync(path.join(componentsRoot, 'index.ts'), 'utf8')
    const exports = [...source.matchAll(/export \{ default as (\w+) \} from '\.\/([^']+)'/g)]
    expect(exports.length).toBeGreaterThan(0)

    const names = new Set()
    const offenders = []
    for (const [, name, rel] of exports) {
      if (names.has(name)) offenders.push(`重复导出：${name}`)
      names.add(name)
      if (!/^[A-Z][A-Za-z0-9]*$/.test(name)) offenders.push(`非 PascalCase 导出名：${name}`)
      if (!LAYERS.some((layer) => rel.startsWith(`${layer}/`))) offenders.push(`层级路径非法：${rel}`)
      if (!fs.existsSync(path.join(componentsRoot, rel))) offenders.push(`文件不存在：${rel}`)
    }
    expect(offenders).toEqual([])
  })

  it('only page-subtree-local components stay outside the public entry', () => {
    const source = fs.readFileSync(path.join(componentsRoot, 'index.ts'), 'utf8')
    const exported = new Set([...source.matchAll(/export \{ default as (\w+) \}/g)].map((match) => match[1]))
    // 仅被同一页面子树或同层内部消费的组件不经公共出口；其余组件必须导出
    const internals = new Set([
      'FilePropertiesDialog',
      'MarkdownEditor',
      'SplitPicker',
      'McpSettingsPanel',
      'McpServerPanel',
      'SqlEditor',
      'SqlHighlight',
      'QueryChart'
    ])
    const missing = layerFiles
      .map((file) => path.basename(file.rel, '.vue'))
      .filter((name) => !exported.has(name) && !internals.has(name))
    expect(missing).toEqual([])
  })
})
