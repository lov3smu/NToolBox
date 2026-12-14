#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

// bin 由宿主 Node 直接执行，不依赖构建后的 TS 源码；模板与校验规则需与仓库结构守卫保持一致。
const USAGE = [
  '用法：ntb-module <id> [--name 显示名称] [--route /路径] [--domain 视图目录] [--group 菜单组] [--root 仓库根目录] [--force] [--help]',
  '',
  '在 NToolBox 仓库中生成 ToolModule 脚手架：shared 清单与契约 spec、renderer 视图与 module.ts、main sidecar、README。',
  '默认写入当前目录；未安装 ntb-module 时可用 node bin/ntb-module-init.mjs 或 npm run scaffold:module -- <id>。'
].join('\n')

const ID_PATTERN = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/
const ID_MAX_LENGTH = 32
const NAME_MAX_LENGTH = 60
const ROUTE_MAX_LENGTH = 120
const ROUTE_PATTERN = /^\/[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*$/
const MENU_GROUPS = new Set(['primary', 'file', 'dev', 'content', 'system', 'extensions', 'settings'])
const MODULE_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">\n      <path d="M14 3h5a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-3l-3 3v3a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h3l3-3V5a2 2 0 0 1 2-2z"/>\n    </svg>'
const REQUIRED_WORKSPACE_FILES = [
  'src/shared/toolModules/index.ts',
  'src/shared/toolModules/types.ts',
  'src/main/toolModules/index.ts',
  'src/main/toolModules/types.ts',
  'src/renderer/src/router/routes.ts'
]

const VALUE_OPTIONS = new Map([
  ['name', 'name'],
  ['route', 'route'],
  ['domain', 'domain'],
  ['dir', 'domain'],
  ['group', 'group'],
  ['root', 'root']
])

function normalizeId(raw) {
  const value = typeof raw === 'string' ? raw.trim() : ''
  if (!value) throw new Error('请提供模块 id，例如：ntb-module demo-tool')
  if (value.length > ID_MAX_LENGTH || !ID_PATTERN.test(value)) {
    throw new Error('模块 id 仅允许小写字母、数字与连字符，必须以小写字母开头，最长 32 位')
  }
  return value
}

function normalizeSegment(raw, fallback, label) {
  const value = typeof raw === 'string' && raw.trim() ? raw.trim() : fallback
  if (value.length > ID_MAX_LENGTH || !ID_PATTERN.test(value)) {
    throw new Error(`${label}仅允许小写字母、数字与连字符，必须以小写字母开头，最长 32 位`)
  }
  return value
}

function normalizeName(raw, fallback) {
  if (raw === undefined || raw === null || raw === '') return fallback
  if (typeof raw !== 'string') throw new Error('显示名称必须是字符串')
  const value = raw.trim()
  if (!value) throw new Error('显示名称不能为空')
  if (value.length > NAME_MAX_LENGTH) throw new Error(`显示名称最长 ${NAME_MAX_LENGTH} 个字符`)
  if (/[\u0000-\u001f\u007f]/.test(value)) throw new Error('显示名称不能包含控制字符或换行')
  return value
}

function normalizeRoute(raw, id) {
  const value = typeof raw === 'string' && raw.trim() ? raw.trim() : `/${id}`
  if (value.length > ROUTE_MAX_LENGTH || !ROUTE_PATTERN.test(value)) {
    throw new Error('路由必须以 / 开头，只允许小写字母、数字、连字符与路径分隔符，且不能包含 ..、查询串或绝对地址')
  }
  return value
}

function normalizeGroup(raw) {
  const value = typeof raw === 'string' && raw.trim() ? raw.trim() : 'dev'
  if (!MENU_GROUPS.has(value)) {
    throw new Error(`菜单组非法：${value}（允许：${[...MENU_GROUPS].join('、')}）`)
  }
  return value
}

function toPascalCase(id) {
  return id
    .split('-')
    .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1))
    .join('')
}

function toCamelCase(id) {
  const pascal = toPascalCase(id)
  return pascal.charAt(0).toLowerCase() + pascal.slice(1)
}

function tsString(value) {
  return `'${String(value)
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')}'`
}

function pathExists(target) {
  try {
    fs.lstatSync(target)
    return true
  } catch {
    return false
  }
}

function isInside(parent, child) {
  const relative = path.relative(parent, child)
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))
}

function assertPathInsideWorkspace(root, target) {
  const sourceRoot = path.join(root, 'src')
  if (!isInside(root, target) || !isInside(sourceRoot, target)) {
    throw new Error(`拒绝写入工作区外的路径：${target}`)
  }
  let probe = target
  while (!pathExists(probe)) {
    const parent = path.dirname(probe)
    if (parent === probe) break
    probe = parent
  }
  let real
  try {
    real = fs.realpathSync(probe)
  } catch {
    throw new Error(`无法解析目标路径：${target}`)
  }
  if (!isInside(root, real)) {
    throw new Error(`拒绝通过符号链接写入工作区外的路径：${target}`)
  }
}

function resolveWorkspaceRoot(raw) {
  const value = raw === undefined || raw === null || raw === '' ? process.cwd() : String(raw).trim()
  if (!value) throw new Error('仓库根目录不能为空')
  const absolute = path.resolve(value)
  let stat
  try {
    stat = fs.statSync(absolute)
  } catch {
    throw new Error(`仓库根目录不存在：${absolute}`)
  }
  if (!stat.isDirectory()) throw new Error(`仓库根目录不是目录：${absolute}`)
  const root = fs.realpathSync(absolute)

  let packageJson
  try {
    packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
  } catch {
    throw new Error(`目标目录不是 NToolBox 仓库根目录（缺少有效 package.json）：${root}`)
  }
  if (!packageJson || packageJson.name !== 'NToolBox') {
    throw new Error(`目标目录不是 NToolBox 仓库根目录（package.json name 必须为 NToolBox）：${root}`)
  }
  for (const relative of REQUIRED_WORKSPACE_FILES) {
    if (!fs.existsSync(path.join(root, relative))) {
      throw new Error(`目标目录缺少 NToolBox 结构文件：${relative}`)
    }
  }
  let viewsStat
  try {
    viewsStat = fs.statSync(path.join(root, 'src/renderer/src/views'))
  } catch {
    throw new Error('目标目录缺少 NToolBox 视图目录：src/renderer/src/views')
  }
  if (!viewsStat.isDirectory()) throw new Error('NToolBox 视图路径不是目录：src/renderer/src/views')

  const sharedIndex = fs.readFileSync(path.join(root, 'src/shared/toolModules/index.ts'), 'utf8')
  const mainIndex = fs.readFileSync(path.join(root, 'src/main/toolModules/index.ts'), 'utf8')
  const routes = fs.readFileSync(path.join(root, 'src/renderer/src/router/routes.ts'), 'utf8')
  if (!sharedIndex.includes('toolModuleManifests')) {
    throw new Error('shared 模块注册表缺少 toolModuleManifests：src/shared/toolModules/index.ts')
  }
  if (!mainIndex.includes('mainToolModules')) {
    throw new Error('main 模块注册表缺少 mainToolModules：src/main/toolModules/index.ts')
  }
  if (!routes.includes('../views/*/module.ts')) {
    throw new Error('渲染路由缺少 ../views/*/module.ts 自动发现：src/renderer/src/router/routes.ts')
  }
  return root
}

function buildRegistrationPlan(root, { id, camel }) {
  const sharedIndex = 'src/shared/toolModules/index.ts'
  const mainIndex = 'src/main/toolModules/index.ts'
  const sharedSource = fs.readFileSync(path.join(root, sharedIndex), 'utf8')
  const mainSource = fs.readFileSync(path.join(root, mainIndex), 'utf8')
  const sharedImportAfter = sharedSource.includes("import { pluginModulesModule } from './plugin-modules.js'")
    ? "import { pluginModulesModule } from './plugin-modules.js'"
    : ''
  const mainImportAfter = mainSource.includes("import { pluginModulesToolModule } from './plugin-modules'")
    ? "import { pluginModulesToolModule } from './plugin-modules'"
    : ''
  return {
    sharedIndex,
    mainIndex,
    sharedImport: `import { ${camel}Module } from './${id}.js'`,
    sharedArrayEntry: `${camel}Module`,
    sharedImportAfter,
    sharedArrayBefore: /\bmarketModule\b/.test(sharedSource) ? 'marketModule' : '',
    mainImport: `import { ${camel}ToolModule } from './${id}'`,
    mainArrayEntry: `${camel}ToolModule`,
    mainImportAfter,
    mainArrayBefore: /\bmarketToolModule\b/.test(mainSource) ? 'marketToolModule' : ''
  }
}

function renderSharedManifest({ id, route, routeName, name, group, camel }) {
  return `import type { ToolModuleManifest } from './types.js'

export const ${camel}Module: ToolModuleManifest = {
  id: ${tsString(id)},
  path: ${tsString(route)},
  routeName: ${tsString(routeName)},
  name: ${tsString(name)},
  description: ${tsString(name)},
  keywords: ${tsString(`${name} ${id}`)},
  icon: ${tsString(MODULE_ICON)},
  menuGroup: ${tsString(group)}
}
`
}

function renderSharedSpec({ id, route, camel }) {
  return `import { describe, expect, it } from 'vitest'
import { tools } from '../navTools'
import { getToolModuleById, getToolModuleByPath, listToolModules } from './index'
import { ${camel}Module } from './${id}'

describe('${id} tool module', () => {
  it('is registered in the shared registry and derived navigation', () => {
    expect(getToolModuleById('${id}')).toBe(${camel}Module)
    expect(getToolModuleByPath('${route}')).toBe(${camel}Module)
    expect(listToolModules().filter((module) => module.id === '${id}')).toEqual([${camel}Module])
    expect(tools.some((tool) => tool.id === '${id}' && tool.path === '${route}')).toBe(true)
  })

  it('stays non-core without skills, capabilities or IPC side effects', () => {
    expect(${camel}Module.core).toBeUndefined()
    expect(${camel}Module.skills).toBeUndefined()
    expect(${camel}Module.capabilities).toBeUndefined()
    expect(${camel}Module.dependencies).toBeUndefined()
  })
})
`
}

function renderMainSidecar({ id, camel }) {
  return `import type { MainToolModule } from './types'

export const ${camel}ToolModule: MainToolModule = {
  id: ${tsString(id)}
}
`
}

function renderViewModule({ id }) {
  return `export const moduleId = ${tsString(id)}

export const loadView = () => import('./index.vue')
`
}

function renderView({ route, routeName, id, camel }) {
  return `<template>
  <PageLayout tool-path="${route}">
    <div class="page-body">
      <section class="panel">
        <div class="panel-body">{{ description }}</div>
      </section>
    </div>
  </PageLayout>
</template>

<script setup lang="ts">
defineOptions({ name: ${tsString(routeName)} })
import { PageLayout } from '@/components'
import { t } from '@/i18n'
import { ${camel}Module } from '@shared/toolModules/${id}'

const description = t(${camel}Module.description)
</script>
`
}

function registrationCliLines(plan) {
  const sharedImportAfter = plan.sharedImportAfter ? `（放在 ${plan.sharedImportAfter} 之后）` : ''
  const sharedArrayBefore = plan.sharedArrayBefore ? `（放在 ${plan.sharedArrayBefore} 之前）` : ''
  const mainImportAfter = plan.mainImportAfter ? `（放在 ${plan.mainImportAfter} 之后）` : ''
  const mainArrayBefore = plan.mainArrayBefore ? `（放在 ${plan.mainArrayBefore} 之前）` : ''
  return [
    `1. ${plan.sharedIndex}：添加 ${plan.sharedImport}${sharedImportAfter}；在 toolModuleManifests 数组加入 ${plan.sharedArrayEntry}${sharedArrayBefore}。`,
    `2. ${plan.mainIndex}：添加 ${plan.mainImport}${mainImportAfter}；在 mainToolModules 数组加入 ${plan.mainArrayEntry}${mainArrayBefore}。`,
    '3. 视图由 src/renderer/src/router/routes.ts 的 import.meta.glob 自动发现，导航由 src/shared/navTools.ts 从清单派生，不需要修改路由表或导航数组。',
    '4. 未生成 IPC / channel / 技能 / 能力；不要手写通道或绕过 app.disabled_modules 生命周期。'
  ]
}

function renderReadme({ id, name, route, routeName, domain, relativeFiles, plan }) {
  const fileList = relativeFiles.map((file) => `- \`${file}\``).join('\n')
  const sharedImportAfter = plan.sharedImportAfter ? `，建议放在 \`${plan.sharedImportAfter}\` 之后` : ''
  const sharedArrayBefore = plan.sharedArrayBefore ? `，建议放在 \`${plan.sharedArrayBefore}\` 之前` : ''
  const mainImportAfter = plan.mainImportAfter ? `，建议放在 \`${plan.mainImportAfter}\` 之后` : ''
  const mainArrayBefore = plan.mainArrayBefore ? `，建议放在 \`${plan.mainArrayBefore}\` 之前` : ''
  return `# ${name}

由 \`ntb-module\` 生成的 ToolModule 脚手架（id：\`${id}\`；路由：\`${route}\`；视图目录：\`src/renderer/src/views/${domain}\`）。

## 生成文件

${fileList}

## 注册

1. \`${plan.sharedIndex}\`：添加 \`${plan.sharedImport}\`${sharedImportAfter}；在 \`toolModuleManifests\` 数组中加入 \`${plan.sharedArrayEntry}\`${sharedArrayBefore}。
2. \`${plan.mainIndex}\`：添加 \`${plan.mainImport}\`${mainImportAfter}；在 \`mainToolModules\` 数组中加入 \`${plan.mainArrayEntry}\`${mainArrayBefore}。
3. 视图由 \`src/renderer/src/router/routes.ts\` 的 \`import.meta.glob('../views/*/module.ts')\` 自动发现，导航由 \`src/shared/navTools.ts\` 从清单派生，不需要修改路由表或导航数组。
4. 本模块默认不注册 IPC / channel / 技能 / 能力，main sidecar 只有 \`id\`；不要设置 \`core\`，也不要在模块外部绕过 \`app.disabled_modules\` 生命周期。需要新增 IPC 时按 \`.agents/rules/ipc-tools.md\` 完成 shared 契约、main handler、preload 与 renderer 包装，并在 main sidecar 的 \`registerIpc\` 中注册，由模块宿主负责禁用撤销。

## 结构守卫与验证

\`tests/projectStructure.spec.ts\`（\`npm run check:structure\`）要求 shared 清单、main sidecar、\`views/${domain}/index.vue\`（含 \`defineOptions({ name: '${routeName}' })\`）与 \`views/${domain}/module.ts\`（\`moduleId\` + \`loadView\`）同时存在。生成的 shared 契约 spec 在注册完成前会失败，这是预期的注册提醒。

\`\`\`bash
npm run check:structure
npm run typecheck
npm run lint:check
npx vitest run src/shared/toolModules/index.spec.ts src/shared/toolModules/${id}.spec.ts src/renderer/src/router/routes.spec.ts
\`\`\`

页面新增的 \`t('…')\` 文案需要在 \`src/shared/locales/en-US/\` 补充英文词条；当前页面只复用清单的 \`description\`，没有新增词条。
`
}

function readDeclaredModuleId(source) {
  return source.match(/export\s+const\s+moduleId\s*=\s*['"]([^'"]+)['"]/)?.[1] || ''
}

function inspectViewDirectory(viewDir, expectedNames, force, id) {
  if (!pathExists(viewDir)) return
  const stat = fs.lstatSync(viewDir)
  if (!stat.isDirectory()) throw new Error(`视图路径已存在且不是普通目录：${viewDir}`)
  const entries = fs.readdirSync(viewDir)
  const unexpected = entries.filter((entry) => !expectedNames.has(entry))
  if (unexpected.length) {
    throw new Error(`视图目录已存在无关文件，拒绝覆盖：${viewDir}（${unexpected.join(', ')}）`)
  }
  if (!force && entries.length) {
    throw new Error(`视图目录中已有目标文件：${viewDir}（使用 --force 覆盖）`)
  }
  if (entries.includes('module.ts')) {
    const moduleId = readDeclaredModuleId(fs.readFileSync(path.join(viewDir, 'module.ts'), 'utf8'))
    if (moduleId && moduleId !== id) {
      throw new Error(`视图目录已被其它 ToolModule 使用：${viewDir}（moduleId=${moduleId}）`)
    }
  }
}

function existingManifestConflicts(root, { id, route, routeName }) {
  const dir = path.join(root, 'src/shared/toolModules')
  const conflicts = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.ts')) continue
    if (entry.name === 'index.ts' || entry.name === 'types.ts' || entry.name.endsWith('.spec.ts')) continue
    if (entry.name === `${id}.ts`) continue
    const source = fs.readFileSync(path.join(dir, entry.name), 'utf8')
    const existingId = source.match(/\bid:\s*['"]([^'"]+)['"]/)?.[1] || ''
    const existingPath = source.match(/\bpath:\s*['"]([^'"]+)['"]/)?.[1] || ''
    const existingRouteName = source.match(/\brouteName:\s*['"]([^'"]+)['"]/)?.[1] || ''
    if (existingId === id || existingPath === route || existingRouteName === routeName) {
      conflicts.push({ file: `src/shared/toolModules/${entry.name}`, id: existingId, path: existingPath })
    }
  }
  if (conflicts.length) {
    const detail = conflicts
      .map((conflict) => `${conflict.file}（id=${conflict.id || '?'} path=${conflict.path || '?'}）`)
      .join('、')
    throw new Error(`与现有 ToolModule 冲突，拒绝生成：${detail}`)
  }
}

export function createToolModuleScaffold(rootInput, options = {}) {
  const id = normalizeId(options.id)
  const domain = normalizeSegment(options.domain ?? options.dir, id, '视图目录')
  const name = normalizeName(options.name, id)
  const route = normalizeRoute(options.route, id)
  const group = normalizeGroup(options.group)
  const routeName = toPascalCase(id)
  const camel = toCamelCase(id)
  const root = resolveWorkspaceRoot(rootInput)
  const plan = buildRegistrationPlan(root, { id, camel })

  existingManifestConflicts(root, { id, route, routeName })

  const fileSpecs = [
    {
      relative: `src/shared/toolModules/${id}.ts`,
      content: renderSharedManifest({ id, route, routeName, name, group, camel })
    },
    { relative: `src/shared/toolModules/${id}.spec.ts`, content: renderSharedSpec({ id, route, camel }) },
    { relative: `src/main/toolModules/${id}.ts`, content: renderMainSidecar({ id, camel }) },
    { relative: `src/renderer/src/views/${domain}/index.vue`, content: renderView({ route, routeName, id, camel }) },
    { relative: `src/renderer/src/views/${domain}/module.ts`, content: renderViewModule({ id }) },
    {
      relative: `src/renderer/src/views/${domain}/README.md`,
      content: ''
    }
  ]
  const relativeFiles = fileSpecs.map((file) => file.relative)
  fileSpecs[fileSpecs.length - 1].content = renderReadme({
    id,
    name,
    route,
    routeName,
    domain,
    relativeFiles,
    plan
  })

  const force = options.force === true
  const viewDir = path.join(root, 'src/renderer/src/views', domain)
  const viewNames = new Set(['index.vue', 'module.ts', 'README.md'])
  inspectViewDirectory(viewDir, viewNames, force, id)

  const existingTargets = []
  const targets = fileSpecs.map((file) => {
    const absolute = path.join(root, ...file.relative.split('/'))
    assertPathInsideWorkspace(root, absolute)
    if (pathExists(absolute)) {
      const stat = fs.lstatSync(absolute)
      if (stat.isSymbolicLink()) throw new Error(`目标文件是符号链接，拒绝写入：${file.relative}`)
      if (!stat.isFile()) throw new Error(`目标路径不是普通文件：${file.relative}`)
      if (
        (file.relative.startsWith('src/shared/toolModules/') || file.relative.startsWith('src/main/toolModules/')) &&
        file.relative.endsWith('.ts')
      ) {
        const existingId = fs.readFileSync(absolute, 'utf8').match(/\bid:\s*['"]([^'"]+)['"]/)?.[1] || ''
        if (existingId && existingId !== id) {
          throw new Error(`目标文件属于其它 ToolModule：${file.relative}（id=${existingId}）`)
        }
      }
      existingTargets.push(file.relative)
    }
    return { ...file, absolute }
  })
  if (existingTargets.length && !force) {
    throw new Error(`目标文件已存在：${existingTargets.join('、')}（使用 --force 覆盖）`)
  }

  for (const target of targets) {
    fs.mkdirSync(path.dirname(target.absolute), { recursive: true })
    fs.writeFileSync(target.absolute, target.content, 'utf8')
  }

  return {
    root,
    id,
    name,
    route,
    routeName,
    domain,
    group,
    sharedSymbol: `${camel}Module`,
    mainSymbol: `${camel}ToolModule`,
    files: targets.map((target) => target.absolute),
    relativeFiles,
    registration: plan
  }
}

export function parseToolModuleArgs(argv = []) {
  const options = { name: '', route: '', domain: '', group: '', root: '', force: false, help: false }
  const positional = []
  const assign = (key, value) => {
    if (!VALUE_OPTIONS.has(key)) throw new Error(`未知参数：--${key}`)
    if (value === '') throw new Error(`选项 --${key} 需要非空值`)
    options[VALUE_OPTIONS.get(key)] = value
  }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = String(argv[index] ?? '')
    if (arg === '--help' || arg === '-h') {
      options.help = true
      continue
    }
    if (arg === '--force') {
      options.force = true
      continue
    }
    if (arg === '--') {
      for (const item of argv.slice(index + 1)) positional.push(String(item))
      break
    }
    if (arg.startsWith('--')) {
      const equals = arg.indexOf('=')
      if (equals > 2) {
        assign(arg.slice(2, equals), arg.slice(equals + 1))
        continue
      }
      const key = arg.slice(2)
      if (!VALUE_OPTIONS.has(key)) throw new Error(`未知参数：${arg}`)
      const value = argv[index + 1]
      if (value === undefined || String(value).startsWith('--')) {
        throw new Error(`选项 --${key} 缺少值`)
      }
      assign(key, String(value))
      index += 1
      continue
    }
    if (arg.startsWith('-') && arg !== '-') throw new Error(`未知参数：${arg}`)
    positional.push(arg)
  }
  return { options, positional }
}

function main(argv = process.argv.slice(2)) {
  let parsed
  try {
    parsed = parseToolModuleArgs(argv)
  } catch (error) {
    process.stderr.write(`错误：${error.message}\n${USAGE}\n`)
    return 2
  }
  if (parsed.options.help) {
    process.stdout.write(`${USAGE}\n`)
    return 0
  }
  if (!parsed.positional.length) {
    process.stdout.write(`${USAGE}\n`)
    return 2
  }
  if (parsed.positional.length > 1) {
    process.stderr.write(`错误：只允许提供一个模块 id（多余参数：${parsed.positional.slice(1).join(' ')}）\n${USAGE}\n`)
    return 2
  }
  try {
    const result = createToolModuleScaffold(parsed.options.root, {
      id: parsed.positional[0],
      name: parsed.options.name,
      route: parsed.options.route,
      domain: parsed.options.domain,
      group: parsed.options.group,
      force: parsed.options.force
    })
    process.stdout.write(`已创建 ToolModule ${result.id}：${result.root}\n`)
    for (const file of result.relativeFiles) process.stdout.write(`  ${file}\n`)
    process.stdout.write('\n注册步骤（尚未自动修改注册表）：\n')
    for (const line of registrationCliLines(result.registration)) process.stdout.write(`${line}\n`)
    process.stdout.write('\n下一步：npm run check:structure、npm run typecheck、npm run lint:check 与相关契约测试。\n')
    return 0
  } catch (error) {
    process.stderr.write(`错误：${error.message}\n`)
    return 1
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main()
}
