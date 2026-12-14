import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { listToolModules } from '../src/shared/toolModules/index'

const root = path.resolve(__dirname, '..')

const requiredPaths = [
  'src/main/index.ts',
  'src/preload/index.ts',
  'src/preload/index.d.ts',
  'src/renderer/index.html',
  'src/renderer/src/main.ts',
  'src/renderer/src/App.vue',
  'src/renderer/src/router/routes.ts',
  'src/shared/toolModules/index.ts',
  'src/shared/ipc.ts',
  'src/shared/ipc',
  'src/main/toolModules/index.ts',
  'src/renderer/src/router/guards.ts',
  'src/renderer/src/types/env.d.ts',
  'src/renderer/src/components/base',
  'src/renderer/src/components/layout',
  'src/renderer/src/components/business',
  'src/renderer/src/components/electron',
  'src/renderer/src/components/base/index.ts',
  'src/renderer/src/components/layout/index.ts',
  'src/renderer/src/components/business/index.ts',
  'src/renderer/src/components/electron/index.ts',
  'src/renderer/src/stores/index.ts',
  'src/renderer/src/constants/ui.ts',
  'src/shared/constants/app.ts',
  'src/renderer/src/ipc/index.ts',
  'src/renderer/src/api/client.ts',
  'src/shared',
  'tests/setup.ts',
  'tests',
  'scripts',
  'resources/icon.png',
  'resources/jdbc/NtbJdbcBridge.class',
  'electron.vite.config.ts',
  'vitest.config.ts',
  'eslint.config.ts',
  'tsconfig.node.json',
  'tsconfig.web.json'
]

const allowedJs = new Set(['bin/ntb-cli.mjs', 'bin/ntb-module-init.mjs', 'bin/ntb-plugin-init.mjs'])

function walk(dir) {
  const result = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) result.push(...walk(full))
    else result.push(full)
  }
  return result
}

function relative(file) {
  return path.relative(root, file).split(path.sep).join('/')
}

function sourceFiles() {
  return ['src', 'tests', 'scripts', 'bin'].flatMap((dir) => walk(path.join(root, dir)))
}

function text(file) {
  return fs.readFileSync(file, 'utf8')
}

describe('project structure', () => {
  it('keeps the electron-vite entry points and layer roots', () => {
    for (const relativePath of requiredPaths) {
      expect(fs.existsSync(path.join(root, relativePath)), relativePath).toBe(true)
    }
  })

  it('keeps runtime JavaScript limited to published CLI launchers', () => {
    const jsFiles = sourceFiles()
      .map(relative)
      .filter((file) => /\.(?:js|jsx|cjs|mjs)$/.test(file))
      .sort()
    expect(jsFiles).toEqual([...allowedJs].sort())
  })

  it('uses TypeScript for every Vue script block', () => {
    const vueFiles = sourceFiles().filter((file) => file.endsWith('.vue'))
    expect(vueFiles.length).toBeGreaterThan(0)
    for (const file of vueFiles) {
      const tags = text(file).match(/<script\b[^>]*>/g) || []
      for (const tag of tags) expect(tag, relative(file)).toContain('lang="ts"')
    }
  })

  it('does not reintroduce @ts-nocheck', () => {
    const offenders = sourceFiles().filter(
      (file) =>
        relative(file) !== 'tests/projectStructure.spec.ts' &&
        /\.(?:ts|vue)$/.test(file) &&
        text(file).includes('@ts-nocheck')
    )
    expect(offenders.map(relative)).toEqual([])
  })

  it('keeps the dependency direction one-way', () => {
    const files = sourceFiles().filter((file) => /\.(?:ts|vue)$/.test(file) && !file.endsWith('.spec.ts'))
    const violations = []
    for (const file of files) {
      const rel = relative(file)
      const body = text(file)
      if (rel.startsWith('src/renderer/') && /from\s+['"][^'"]*(?:src\/main|src\/preload)/.test(body)) {
        violations.push(rel)
      }
      if (rel.startsWith('src/main/') && /from\s+['"][^'"]*renderer\/src/.test(body)) {
        violations.push(rel)
      }
      if (rel.startsWith('src/shared/') && /from\s+['"](?:electron|[^'"]*(?:src\/main|src\/renderer))/.test(body)) {
        violations.push(rel)
      }
      if (rel.startsWith('src/preload/') && /from\s+['"][^'"]*(?:src\/main|src\/renderer)/.test(body)) {
        violations.push(rel)
      }
    }
    expect([...new Set(violations)]).toEqual([])
  })

  it('keeps module specs next to source and no legacy *.test.ts', () => {
    const all = sourceFiles()
    expect(all.filter((file) => file.endsWith('.test.ts'))).toEqual([])
    const sourceSpecs = all.filter((file) => relative(file).startsWith('src/') && file.endsWith('.spec.ts'))
    const integrationSpecs = all.filter((file) => relative(file).startsWith('tests/') && file.endsWith('.spec.ts'))
    expect(sourceSpecs.length).toBeGreaterThan(100)
    expect(integrationSpecs.length).toBeGreaterThan(0)
  })

  it('keeps tests out of src and uses TS configs', () => {
    const misplaced = sourceFiles()
      .map(relative)
      .filter((file) => file.startsWith('src/') && /\.test\./.test(file))
    expect(misplaced).toEqual([])
    for (const config of ['electron.vite.config.ts', 'vitest.config.ts', 'eslint.config.ts']) {
      expect(fs.existsSync(path.join(root, config)), config).toBe(true)
    }
  })

  it('declares the shared renderer aliases', () => {
    const tsconfig = text(path.join(root, 'tsconfig.json'))
    expect(tsconfig).toContain('"@/*"')
    expect(tsconfig).toContain('"@shared/*"')
    expect(tsconfig).toContain('"@resources/*"')
    expect(tsconfig).not.toContain('"@assets/*"')
  })

  it('keeps views in domain folders named and routes lazy with title metadata', () => {
    const viewsDir = path.join(root, 'src/renderer/src/views')
    const entries = fs.readdirSync(viewsDir, { withFileTypes: true })
    expect(entries.filter((entry) => entry.isFile() && entry.name.endsWith('.vue'))).toEqual([])
    const viewDirs = entries.filter((entry) => entry.isDirectory())
    expect(viewDirs.length).toBeGreaterThan(0)
    for (const entry of viewDirs) {
      const indexPath = path.join(viewsDir, entry.name, 'index.vue')
      expect(fs.existsSync(indexPath), entry.name).toBe(true)
      expect(text(indexPath), entry.name).toContain('defineOptions({ name: ')
      const modulePath = path.join(viewsDir, entry.name, 'module.ts')
      expect(fs.existsSync(modulePath), entry.name).toBe(true)
      expect(text(modulePath), entry.name).toContain("export const loadView = () => import('./index.vue')")
    }
    const routeBody = text(path.join(root, 'src/renderer/src/router/routes.ts'))
    expect(routeBody).toContain('toolModuleManifests')
    expect(routeBody).toContain("import.meta.glob<ToolViewModule>('../views/*/module.ts'")
    expect(routeBody).toContain('loadView')
  })

  it('keeps native access behind the renderer API boundary', () => {
    const allowed = new Set(['src/renderer/src/ipc/index.ts'])
    const offenders = sourceFiles()
      .filter((file) => /\.(?:ts|vue)$/.test(file) && !file.endsWith('.spec.ts'))
      .filter((file) => relative(file).startsWith('src/renderer/') && !allowed.has(relative(file)))
      .filter((file) => /window\.electronAPI|window\['electronAPI'\]/.test(text(file)))
      .map(relative)
    expect(offenders).toEqual([])
  })

  it('keeps BrowserWindow security preferences explicit', () => {
    const windows = text(path.join(root, 'src/main/windows/index.ts'))
    expect((windows.match(/sandbox: true/g) || []).length).toBeGreaterThanOrEqual(3)
    expect(windows).toContain('contextIsolation: true')
    expect(windows).toContain('nodeIntegration: false')
  })

  it('keeps layer indexes explicit and preload contract present', () => {
    for (const layer of ['base', 'layout', 'business', 'electron']) {
      const indexPath = path.join(root, 'src/renderer/src/components', layer, 'index.ts')
      expect(fs.existsSync(indexPath), layer).toBe(true)
      expect(text(indexPath), layer).not.toContain('export *')
    }
    const preloadDts = text(path.join(root, 'src/preload/index.d.ts'))
    expect(preloadDts).toContain('interface Window')
    expect(preloadDts).toContain('electronAPI')
  })

  it('keeps skill sources TS and manifests valid', () => {
    const skillsRoot = path.join(root, 'src/main/skills/builtin')
    for (const entry of fs.readdirSync(skillsRoot, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue
      const dir = path.join(skillsRoot, entry.name)
      expect(fs.existsSync(path.join(dir, 'skill.json')), entry.name).toBe(true)
      if (fs.existsSync(path.join(dir, 'handler.js'))) {
        throw new Error(`${entry.name} must keep handler.ts, not handler.js`)
      }
    }
  })

  it('keeps a main-process module sidecar for every shared tool module', () => {
    for (const module of listToolModules()) {
      expect(fs.existsSync(path.join(root, 'src/main/toolModules', `${module.id}.ts`)), module.id).toBe(true)
    }
  })
})
