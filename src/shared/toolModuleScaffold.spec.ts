import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import ts from 'typescript'
import { parse as parseSfc } from 'vue/compiler-sfc'
import { afterEach, describe, expect, it } from 'vitest'
import { createToolModuleScaffold, parseToolModuleArgs } from '../../bin/ntb-module-init.mjs'

const binPath = path.resolve(__dirname, '../../bin/ntb-module-init.mjs')
const created = []

function writeRelative(root, relative, content) {
  const file = path.join(root, ...relative.split('/'))
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, content, 'utf8')
  return file
}

function makeWorkspace() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ntb-module-scaffold-'))
  created.push(root)
  writeRelative(root, 'package.json', JSON.stringify({ name: 'NToolBox' }))
  writeRelative(
    root,
    'src/shared/toolModules/types.ts',
    'export type ToolModuleManifest = { id: string; path: string; routeName: string }\n'
  )
  writeRelative(
    root,
    'src/shared/toolModules/market.ts',
    [
      "import type { ToolModuleManifest } from './types.js'",
      '',
      'export const marketModule: ToolModuleManifest = {',
      "  id: 'market',",
      "  path: '/market',",
      "  routeName: 'Market'",
      '}',
      ''
    ].join('\n')
  )
  writeRelative(
    root,
    'src/shared/toolModules/index.ts',
    [
      "import { marketModule } from './market.js'",
      "import type { ToolModuleManifest } from './types.js'",
      '',
      'export const toolModuleManifests: readonly ToolModuleManifest[] = Object.freeze([marketModule])'
    ].join('\n')
  )
  writeRelative(root, 'src/main/toolModules/types.ts', 'export type MainToolModule = { id: string }\n')
  writeRelative(
    root,
    'src/main/toolModules/index.ts',
    [
      "import type { MainToolModule } from './types'",
      '',
      'export const mainToolModules: readonly MainToolModule[] = Object.freeze([])'
    ].join('\n')
  )
  writeRelative(
    root,
    'src/renderer/src/router/routes.ts',
    "const viewModules = import.meta.glob('../views/*/module.ts', { eager: true })\nexport { viewModules }\n"
  )
  fs.mkdirSync(path.join(root, 'src/renderer/src/views'), { recursive: true })
  return root
}

function read(root, relative) {
  return fs.readFileSync(path.join(root, ...relative.split('/')), 'utf8')
}

function expectValidTs(source, filename) {
  const result = ts.transpileModule(source, {
    fileName: filename,
    reportDiagnostics: true,
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }
  })
  const errors = (result.diagnostics || []).filter((diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error)
  expect(errors, filename).toEqual([])
}

function expectValidVue(source) {
  const { descriptor, errors } = parseSfc(source, { filename: 'index.vue' })
  expect(errors).toEqual([])
  expect(descriptor.template).toBeTruthy()
  expect(descriptor.scriptSetup?.lang).toBe('ts')
  expectValidTs(descriptor.scriptSetup?.content || '', 'index.vue.ts')
}

function runCli(args, cwd) {
  return spawnSync(process.execPath, [binPath, ...args], { cwd, encoding: 'utf8' })
}

afterEach(() => {
  while (created.length) {
    fs.rmSync(created.pop(), { recursive: true, force: true })
  }
})

describe('ToolModule 脚手架', () => {
  it('generates the shared manifest, spec, main sidecar, view sidecars and README', () => {
    const root = makeWorkspace()
    const result = createToolModuleScaffold(root, {
      id: 'hello-module',
      name: '你好模块',
      route: '/hello',
      domain: 'hello',
      group: 'content'
    })

    expect(result.id).toBe('hello-module')
    expect(result.routeName).toBe('HelloModule')
    expect(result.sharedSymbol).toBe('helloModuleModule')
    expect(result.mainSymbol).toBe('helloModuleToolModule')
    expect(result.relativeFiles).toEqual([
      'src/shared/toolModules/hello-module.ts',
      'src/shared/toolModules/hello-module.spec.ts',
      'src/main/toolModules/hello-module.ts',
      'src/renderer/src/views/hello/index.vue',
      'src/renderer/src/views/hello/module.ts',
      'src/renderer/src/views/hello/README.md'
    ])
    for (const file of result.files) expect(fs.existsSync(file)).toBe(true)

    const manifest = read(root, 'src/shared/toolModules/hello-module.ts')
    expect(manifest).toContain("import type { ToolModuleManifest } from './types.js'")
    expect(manifest).toContain("id: 'hello-module'")
    expect(manifest).toContain("path: '/hello'")
    expect(manifest).toContain("routeName: 'HelloModule'")
    expect(manifest).toContain("name: '你好模块'")
    expect(manifest).toContain("description: '你好模块'")
    expect(manifest).toContain("menuGroup: 'content'")
    expect(manifest).toContain("icon: '<svg")
    expect(manifest).not.toMatch(/\bcore\s*:/)
    expect(manifest).not.toMatch(/\bskills\s*:/)
    expect(manifest).not.toMatch(/\bcapabilities\s*:/)
    expect(manifest).not.toMatch(/\bdependencies\s*:/)
    expect(manifest).not.toMatch(/ipc/i)
    expectValidTs(manifest, 'hello-module.ts')

    const spec = read(root, 'src/shared/toolModules/hello-module.spec.ts')
    expect(spec).toContain("import { helloModuleModule } from './hello-module'")
    expect(spec).toContain("getToolModuleById('hello-module')")
    expect(spec).toContain('toEqual([helloModuleModule])')
    expect(spec).toContain('stays non-core without skills, capabilities or IPC side effects')
    expectValidTs(spec, 'hello-module.spec.ts')

    const mainSidecar = read(root, 'src/main/toolModules/hello-module.ts')
    expect(mainSidecar).toContain("import type { MainToolModule } from './types'")
    expect(mainSidecar).toContain('export const helloModuleToolModule: MainToolModule = {')
    expect(mainSidecar).toContain("id: 'hello-module'")
    expect(mainSidecar).not.toMatch(/registerIpc|ipcMain|IPC_CHANNELS|handle\(/)
    expectValidTs(mainSidecar, 'hello-module.ts')

    const viewModule = read(root, 'src/renderer/src/views/hello/module.ts')
    expect(viewModule).toBe(
      "export const moduleId = 'hello-module'\n\nexport const loadView = () => import('./index.vue')\n"
    )
    expectValidTs(viewModule, 'module.ts')

    const view = read(root, 'src/renderer/src/views/hello/index.vue')
    expect(view).toContain('<PageLayout tool-path="/hello">')
    expect(view).toContain("defineOptions({ name: 'HelloModule' })")
    expect(view).toContain("import { helloModuleModule } from '@shared/toolModules/hello-module'")
    expect(view).toContain('const description = t(helloModuleModule.description)')
    expect(view).not.toContain('<input')
    expect(view).not.toContain('<button')
    expect(view).not.toContain('window.electronAPI')
    expect(view).not.toContain('ipcRenderer')
    expectValidVue(view)

    const readme = read(root, 'src/renderer/src/views/hello/README.md')
    for (const file of result.relativeFiles) expect(readme).toContain(file)
    expect(readme).toContain("import { helloModuleModule } from './hello-module.js'")
    expect(readme).toContain("import { helloModuleToolModule } from './hello-module'")
    expect(readme).toContain('toolModuleManifests')
    expect(readme).toContain('mainToolModules')
    expect(readme).toContain('marketModule')
    expect(readme).toContain('不需要修改路由表')
    expect(readme).toContain('npm run check:structure')
    expect(readme).toContain("defineOptions({ name: 'HelloModule' })")
    expect(result.registration.sharedArrayBefore).toBe('marketModule')
    expect(result.registration.mainArrayBefore).toBe('')
  })

  it('uses minimal non-core defaults without skills, capabilities or IPC', () => {
    const root = makeWorkspace()
    const result = createToolModuleScaffold(root, { id: 'minimal' })

    expect(result.route).toBe('/minimal')
    expect(result.domain).toBe('minimal')
    expect(result.group).toBe('dev')
    expect(result.sharedSymbol).toBe('minimalModule')

    const manifest = read(root, 'src/shared/toolModules/minimal.ts')
    expect(manifest).toContain("id: 'minimal'")
    expect(manifest).toContain("path: '/minimal'")
    expect(manifest).toContain("routeName: 'Minimal'")
    expect(manifest).toContain("name: 'minimal'")
    expect(manifest).toContain("menuGroup: 'dev'")
    expect(manifest).not.toMatch(/\bcore\s*:/)
    expect(manifest).not.toMatch(/\bskills\s*:/)
    expect(manifest).not.toMatch(/\bcapabilities\s*:/)
    expect(manifest).not.toMatch(/\btrayGroup\s*:/)
    const mainSidecar = read(root, 'src/main/toolModules/minimal.ts')
    expect(mainSidecar).not.toMatch(/registerIpc|ipcMain|IPC_CHANNELS|handle\(/)
    expect(fs.existsSync(path.join(root, 'src/renderer/src/views/minimal/index.vue'))).toBe(true)
    expectValidTs(manifest, 'minimal.ts')
    expectValidTs(mainSidecar, 'minimal.ts')
  })

  it('escapes quotes and backslashes in generated TypeScript strings', () => {
    const root = makeWorkspace()
    const result = createToolModuleScaffold(root, { id: 'escape-check', name: "O'Reilly \\ 示例" })
    expect(result.route).toBe('/escape-check')

    const manifest = read(root, 'src/shared/toolModules/escape-check.ts')
    expect(manifest).toContain("name: 'O\\'Reilly \\\\ 示例'")
    expectValidTs(manifest, 'escape-check.ts')
    expectValidVue(read(root, 'src/renderer/src/views/escape-check/index.vue'))
  })

  it('rejects invalid ids, names, routes, view directories and menu groups without writing files', () => {
    const root = makeWorkspace()
    const sharedDir = path.join(root, 'src/shared/toolModules')
    const viewsDir = path.join(root, 'src/renderer/src/views')
    const before = fs.readdirSync(sharedDir).sort()
    const cases = [
      ['empty id', { id: '' }],
      ['traversal id', { id: '../escape' }],
      ['absolute id', { id: '/escape' }],
      ['uppercase id', { id: 'Bad' }],
      ['underscore id', { id: 'bad_id' }],
      ['double hyphen id', { id: 'bad--id' }],
      ['long id', { id: 'a'.repeat(33) }],
      ['newline name', { id: 'bad-name', name: 'bad\nname' }],
      ['blank name', { id: 'bad-name', name: '   ' }],
      ['long name', { id: 'bad-name', name: 'x'.repeat(61) }],
      ['relative route', { id: 'bad-route', route: 'relative' }],
      ['protocol-relative route', { id: 'bad-route', route: '//evil' }],
      ['dot-dot route', { id: 'bad-route', route: '/a/../b' }],
      ['uppercase route', { id: 'bad-route', route: '/Upper' }],
      ['query route', { id: 'bad-route', route: '/a?x=1' }],
      ['root route', { id: 'bad-route', route: '/' }],
      ['absolute url route', { id: 'bad-route', route: 'https://example.com/a' }],
      ['backslash route', { id: 'bad-route', route: '/a\\b' }],
      ['traversal domain', { id: 'bad-domain', domain: '../escape' }],
      ['nested domain', { id: 'bad-domain', domain: 'a/b' }],
      ['backslash domain', { id: 'bad-domain', domain: 'a\\b' }],
      ['uppercase domain', { id: 'bad-domain', domain: 'Bad' }],
      ['unknown group', { id: 'bad-group', group: 'unknown' }]
    ]
    for (const [label, options] of cases) {
      expect(() => createToolModuleScaffold(root, options), label).toThrow()
    }

    expect(fs.readdirSync(sharedDir).sort()).toEqual(before)
    expect(fs.readdirSync(viewsDir)).toEqual([])
    expect(fs.existsSync(path.join(root, 'src/main/toolModules/escape.ts'))).toBe(false)
    expect(fs.existsSync(path.join(root, 'escape'))).toBe(false)
  })

  it('requires an NToolBox workspace root before writing anything', () => {
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'ntb-module-outside-'))
    created.push(outside)
    expect(() => createToolModuleScaffold(outside, { id: 'outside' })).toThrow(/package\.json|NToolBox/)
    expect(fs.readdirSync(outside)).toEqual([])

    const wrongName = makeWorkspace()
    fs.writeFileSync(path.join(wrongName, 'package.json'), JSON.stringify({ name: 'OtherApp' }), 'utf8')
    expect(() => createToolModuleScaffold(wrongName, { id: 'outside' })).toThrow(/NToolBox/)
    expect(fs.readdirSync(path.join(wrongName, 'src/renderer/src/views'))).toEqual([])

    const missingStructure = makeWorkspace()
    fs.rmSync(path.join(missingStructure, 'src/main/toolModules/index.ts'))
    expect(() => createToolModuleScaffold(missingStructure, { id: 'missing' })).toThrow(/结构文件/)
    expect(fs.readdirSync(path.join(missingStructure, 'src/renderer/src/views'))).toEqual([])
  })

  it('does not follow a symlinked view root outside the workspace', () => {
    const root = makeWorkspace()
    const viewsDir = path.join(root, 'src/renderer/src/views')
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'ntb-module-link-'))
    created.push(outside)
    fs.rmdirSync(viewsDir)
    try {
      fs.symlinkSync(outside, viewsDir, 'dir')
    } catch {
      fs.mkdirSync(viewsDir)
      return
    }
    expect(() => createToolModuleScaffold(root, { id: 'escape-check' })).toThrow(/工作区外|目标路径/)
    expect(fs.readdirSync(outside)).toEqual([])
  })

  it('protects existing files and unrelated view content, and overwrites targets only with --force', () => {
    const root = makeWorkspace()
    const manifestPath = path.join(root, 'src/shared/toolModules/overwrite-check.ts')
    const viewsDir = path.join(root, 'src/renderer/src/views')

    fs.mkdirSync(path.dirname(manifestPath), { recursive: true })
    fs.writeFileSync(manifestPath, '// keep me\n', 'utf8')
    expect(() => createToolModuleScaffold(root, { id: 'overwrite-check' })).toThrow(/已存在/)
    expect(fs.readFileSync(manifestPath, 'utf8')).toBe('// keep me\n')
    expect(fs.readdirSync(viewsDir)).toEqual([])

    const first = createToolModuleScaffold(root, { id: 'overwrite-check', force: true })
    expect(first.files).toContain(manifestPath)
    expect(fs.readFileSync(manifestPath, 'utf8')).toContain("id: 'overwrite-check'")

    fs.writeFileSync(manifestPath, '// edited again\n', 'utf8')
    expect(() => createToolModuleScaffold(root, { id: 'overwrite-check' })).toThrow(/已有|已存在/)
    expect(fs.readFileSync(manifestPath, 'utf8')).toBe('// edited again\n')

    const viewDir = path.join(root, 'src/renderer/src/views/overwrite-check')
    fs.writeFileSync(path.join(viewDir, 'notes.txt'), 'keep', 'utf8')
    expect(() => createToolModuleScaffold(root, { id: 'overwrite-check', force: true })).toThrow(/无关文件/)
    expect(fs.readFileSync(path.join(viewDir, 'notes.txt'), 'utf8')).toBe('keep')
  })

  it('refuses id, route and routeName collisions with other manifests even with --force', () => {
    const root = makeWorkspace()
    writeRelative(
      root,
      'src/shared/toolModules/other.ts',
      [
        "import type { ToolModuleManifest } from './types.js'",
        '',
        'export const otherModule: ToolModuleManifest = {',
        "  id: 'other',",
        "  path: '/other',",
        "  routeName: 'Demo'",
        '}',
        ''
      ].join('\n')
    )

    expect(() => createToolModuleScaffold(root, { id: 'shop', route: '/market' })).toThrow(/冲突/)
    expect(() => createToolModuleScaffold(root, { id: 'shop', route: '/other', force: true })).toThrow(/冲突/)
    expect(() => createToolModuleScaffold(root, { id: 'demo', route: '/demo' })).toThrow(/冲突/)

    writeRelative(root, 'src/renderer/src/views/market/index.vue', '<template><div /></template>\n')
    writeRelative(root, 'src/renderer/src/views/market/module.ts', "export const moduleId = 'market'\n")
    expect(() =>
      createToolModuleScaffold(root, { id: 'beauty', domain: 'market', route: '/beauty', force: true })
    ).toThrow(/已被其它 ToolModule 使用/)
    expect(read(root, 'src/renderer/src/views/market/module.ts')).toBe("export const moduleId = 'market'\n")

    writeRelative(
      root,
      'src/shared/toolModules/wrong-file.ts',
      "import type { ToolModuleManifest } from './types.js'\n\nexport const wrongFileModule: ToolModuleManifest = {\n  id: 'another',\n  path: '/another',\n  routeName: 'Another'\n}\n"
    )
    expect(() => createToolModuleScaffold(root, { id: 'wrong-file', force: true })).toThrow(/属于其它 ToolModule/)
    expect(read(root, 'src/shared/toolModules/wrong-file.ts')).toContain("id: 'another'")

    expect(fs.existsSync(path.join(root, 'src/renderer/src/views/shop'))).toBe(false)
    expect(fs.existsSync(path.join(root, 'src/renderer/src/views/demo'))).toBe(false)
    expect(fs.existsSync(path.join(root, 'src/shared/toolModules/shop.ts'))).toBe(false)
  })

  it('parses CLI options and reports invalid argument shapes', () => {
    expect(
      parseToolModuleArgs([
        'demo',
        '--name=Foo',
        '--route',
        '/foo',
        '--dir=views-foo',
        '--group',
        'content',
        '--root',
        '/tmp/repo',
        '--force'
      ])
    ).toEqual({
      options: {
        name: 'Foo',
        route: '/foo',
        domain: 'views-foo',
        group: 'content',
        root: '/tmp/repo',
        force: true,
        help: false
      },
      positional: ['demo']
    })
    expect(() => parseToolModuleArgs(['demo', '--name'])).toThrow(/缺少值/)
    expect(() => parseToolModuleArgs(['demo', '--name='])).toThrow(/非空值/)
    expect(() => parseToolModuleArgs(['demo', '--unknown'])).toThrow(/未知参数/)
    expect(() => parseToolModuleArgs(['demo', '-x'])).toThrow(/未知参数/)
  })

  it('exposes a --help entry and usage exit codes', () => {
    const root = makeWorkspace()
    const help = runCli(['--help'], root)
    expect(help.status).toBe(0)
    expect(help.stdout).toContain('用法：ntb-module')
    expect(help.stdout).toContain('--domain')

    const missing = runCli([], root)
    expect(missing.status).toBe(2)
    expect(missing.stdout).toContain('用法：ntb-module')

    const unknown = runCli(['--unknown', 'demo'], root)
    expect(unknown.status).toBe(2)
    expect(unknown.stderr).toContain('未知参数')

    const extra = runCli(['one', 'two'], root)
    expect(extra.status).toBe(2)
    expect(extra.stderr).toContain('只允许提供一个模块 id')
    expect(fs.readdirSync(path.join(root, 'src/renderer/src/views'))).toEqual([])
  })

  it('runs through host Node, prints registration steps and honors --force', () => {
    const root = makeWorkspace()
    const generated = runCli(['cli-demo', '--name', 'CLI 演示', '--group', 'dev'], root)
    expect(generated.status).toBe(0)
    expect(generated.stdout).toContain('已创建 ToolModule cli-demo')
    expect(generated.stdout).toContain('src/shared/toolModules/cli-demo.ts')
    expect(generated.stdout).toContain("import { cliDemoModule } from './cli-demo.js'")
    expect(generated.stdout).toContain('不需要修改路由表')
    expect(fs.existsSync(path.join(root, 'src/renderer/src/views/cli-demo/README.md'))).toBe(true)

    const repeated = runCli(['cli-demo'], root)
    expect(repeated.status).toBe(1)
    expect(repeated.stderr).toContain('错误：')
    expect(repeated.stderr).toContain('已有')

    const forced = runCli(['cli-demo', '--force'], root)
    expect(forced.status).toBe(0)

    const escaped = runCli(['--root', root, 'escape-cli', '--domain', '../../escape'], root)
    expect(escaped.status).toBe(1)
    expect(escaped.stderr).toContain('视图目录')
    expect(fs.existsSync(path.join(root, 'escape'))).toBe(false)
  })
})
