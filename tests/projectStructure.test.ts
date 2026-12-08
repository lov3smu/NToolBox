import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const root = path.resolve(__dirname, '..')

const requiredPaths = [
  'src/main/index.ts',
  'src/preload/index.ts',
  'src/renderer/index.html',
  'src/renderer/src/main.ts',
  'src/renderer/src/App.vue',
  'src/renderer/src/components/base',
  'src/renderer/src/components/layout',
  'src/renderer/src/components/business',
  'src/renderer/src/components/electron',
  'src/shared',
  'tests',
  'scripts',
  'resources/icon.png',
  'resources/jdbc/NtbJdbcBridge.class',
  'electron.vite.config.ts',
  'vitest.config.ts',
  'eslint.config.ts'
]

const allowedJs = new Set(['bin/ntb-cli.mjs', 'bin/ntb-plugin-init.mjs'])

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
        relative(file) !== 'tests/projectStructure.test.ts' &&
        /\.(?:ts|vue)$/.test(file) &&
        text(file).includes('@ts-nocheck')
    )
    expect(offenders.map(relative)).toEqual([])
  })

  it('keeps the dependency direction one-way', () => {
    const files = sourceFiles().filter((file) => /\.(?:ts|vue)$/.test(file))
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

  it('keeps tests out of src and uses TS configs', () => {
    const misplaced = sourceFiles()
      .map(relative)
      .filter((file) => file.startsWith('src/') && /\.(?:test|spec)\./.test(file))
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
})
