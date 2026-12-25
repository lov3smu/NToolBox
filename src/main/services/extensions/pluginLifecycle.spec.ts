import fs from 'fs'
import os from 'os'
import path from 'path'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../utils/path', () => ({
  getDataDir: () => globalThis.__pluginState.dataDir
}))
vi.mock('../../utils/index', () => ({
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }
}))
vi.mock('../i18n', () => ({
  t: (key, params = {}) => key.replace(/\{(\w+)\}/g, (_, name) => params[name] ?? '')
}))
vi.mock('../config', () => ({
  getConfig: () => globalThis.__pluginState.config,
  saveConfig: async (patch) => {
    const state = globalThis.__pluginState
    state.saved.push(patch)
    if (!state.saveOk) return false
    state.config = { ...state.config, extensions: { ...state.config.extensions, ...(patch.extensions || {}) } }
    return true
  }
}))
vi.mock('./skills', () => ({
  getSkills: () => globalThis.__pluginState.skills,
  getUserSkillsDirectory: () => globalThis.__pluginState.skillsDir,
  initSkills: vi.fn(async () => {}),
  installSkill: vi.fn(async (source) => {
    const state = globalThis.__pluginState
    state.installed.push(source)
    if (state.failSkill && String(source).includes(state.failSkill)) {
      return { success: false, error: `install failed: ${path.basename(String(source))}` }
    }
    return { success: true, name: path.basename(String(source)) }
  }),
  uninstallSkill: vi.fn(async (name) => {
    globalThis.__pluginState.uninstalled.push(name)
    return { success: true }
  })
}))
vi.mock('./mcp', () => ({
  reloadMcpFromConfig: vi.fn(async () => {
    globalThis.__pluginState.mcpReloads += 1
  })
}))
vi.mock('./pluginSandbox', () => ({
  clearPluginSandboxStorage: vi.fn(async (name) => {
    globalThis.__pluginState.cleared.push(name)
  })
}))

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ntb-plugin-lifecycle-'))
globalThis.__pluginState = {
  dataDir: '',
  skillsDir: path.join(tempRoot, 'user-skills'),
  config: { extensions: { mcp_servers: [], disabled_skills: [] } },
  saved: [],
  saveOk: true,
  skills: [],
  installed: [],
  uninstalled: [],
  cleared: [],
  mcpReloads: 0,
  failSkill: null
}

const {
  getInstalledPlugins,
  getPluginRecord,
  getSandboxHash,
  approvePluginSandbox,
  installPluginBundle,
  rollbackPlugin,
  setPluginEnabled,
  uninstallPlugin
} = await import('./plugins')

afterAll(() => {
  fs.rmSync(tempRoot, { recursive: true, force: true })
})

beforeEach(() => {
  const state = globalThis.__pluginState
  state.dataDir = fs.mkdtempSync(path.join(tempRoot, 'data-'))
  state.config = { extensions: { mcp_servers: [], disabled_skills: [] } }
  state.saved = []
  state.saveOk = true
  state.skills = []
  state.installed = []
  state.uninstalled = []
  state.cleared = []
  state.mcpReloads = 0
  state.failSkill = null
  fs.mkdirSync(state.skillsDir, { recursive: true })
})

function pluginDir(name = 'demo') {
  return path.join(globalThis.__pluginState.dataDir, 'plugins', name)
}

function backupDir(name = 'demo') {
  return path.join(globalThis.__pluginState.dataDir, 'plugins', '.backups', name)
}

function writeRegistry(records) {
  const file = path.join(globalThis.__pluginState.dataDir, 'plugins.json')
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify({ plugins: records }, null, 2))
}

function readRegistry() {
  const file = path.join(globalThis.__pluginState.dataDir, 'plugins.json')
  return JSON.parse(fs.readFileSync(file, 'utf8')).plugins
}

function demoRecord(overrides = {}) {
  return {
    name: 'demo',
    version: '1.0.0',
    skills: ['alpha', 'beta'],
    connectors: ['gh'],
    enabled: true,
    ...overrides
  }
}

function writePluginFixture(name, manifest, skillNames = []) {
  const root = path.join(tempRoot, 'fixture', name)
  fs.mkdirSync(root, { recursive: true })
  fs.writeFileSync(path.join(root, 'plugin.json'), JSON.stringify(manifest, null, 2))
  for (const skillName of skillNames) {
    const dir = path.join(root, skillName)
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, 'skill.json'), JSON.stringify({ name: skillName, version: '1.0.0' }))
  }
  return root
}

describe('插件启用与停用', () => {
  beforeEach(() => {
    writeRegistry([demoRecord(), demoRecord({ name: 'other', skills: ['gamma'], connectors: ['files'] })])
    globalThis.__pluginState.config.extensions.mcp_servers = [
      { name: 'gh', command: 'npx' },
      { name: 'files', command: 'npx' }
    ]
  })

  it('停用插件时禁用技能并关闭自己的连接器', async () => {
    const result: any = await setPluginEnabled('demo', false)
    expect(result).toEqual({ success: true, name: 'demo', enabled: false })

    expect(readRegistry().find((record) => record.name === 'demo').enabled).toBe(false)
    const patch = globalThis.__pluginState.saved.at(-1)
    expect([...patch.extensions.disabled_skills].sort()).toEqual(['alpha', 'beta'])
    expect(patch.extensions.mcp_servers).toEqual([
      { name: 'gh', command: 'npx', enabled: false },
      { name: 'files', command: 'npx' }
    ])
    expect(globalThis.__pluginState.mcpReloads).toBe(1)
  })

  it('重新启用时恢复技能并从停用名单移除', async () => {
    writeRegistry([demoRecord({ enabled: false })])
    globalThis.__pluginState.config.extensions.disabled_skills = ['alpha', 'beta', 'keep-me']
    globalThis.__pluginState.config.extensions.mcp_servers = [{ name: 'gh', command: 'npx', enabled: false }]

    const result: any = await setPluginEnabled('demo', true)
    expect(result.success).toBe(true)
    expect(readRegistry()[0].enabled).toBe(true)
    const patch = globalThis.__pluginState.saved.at(-1)
    expect(patch.extensions.disabled_skills).toEqual(['keep-me'])
    expect(patch.extensions.mcp_servers).toEqual([{ name: 'gh', command: 'npx', enabled: true }])
  })

  it('保存失败时回滚注册表状态', async () => {
    globalThis.__pluginState.saveOk = false
    const result: any = await setPluginEnabled('demo', false)
    expect(result).toEqual({ success: false, error: '保存插件状态失败' })
    expect(readRegistry().find((record) => record.name === 'demo').enabled).toBe(true)
  })

  it('状态未变化时直接返回成功且不写配置', async () => {
    const result: any = await setPluginEnabled('demo', true)
    expect(result.success).toBe(true)
    expect(globalThis.__pluginState.saved).toEqual([])
    expect(globalThis.__pluginState.mcpReloads).toBe(0)
  })

  it('重新启用时恢复连接器停用前的启用状态', async () => {
    globalThis.__pluginState.config.extensions.mcp_servers = [
      { name: 'gh', command: 'npx', enabled: false },
      { name: 'files', command: 'npx' }
    ]
    await setPluginEnabled('demo', false)
    expect(readRegistry().find((record) => record.name === 'demo').connectorStates.gh).toBe(false)
    await setPluginEnabled('demo', true)
    const patch = globalThis.__pluginState.saved.at(-1)
    expect(patch.extensions.mcp_servers).toEqual([
      { name: 'gh', command: 'npx', enabled: false },
      { name: 'files', command: 'npx' }
    ])
  })
})

describe('插件卸载', () => {
  it('移除技能、连接器、目录、备份与沙箱数据', async () => {
    writeRegistry([demoRecord()])
    globalThis.__pluginState.config.extensions.mcp_servers = [
      { name: 'gh', command: 'npx' },
      { name: 'files', command: 'npx' }
    ]
    fs.mkdirSync(pluginDir(), { recursive: true })
    fs.mkdirSync(path.join(pluginDir(), '.backups', 'demo'), { recursive: true })

    const result: any = await uninstallPlugin('demo')
    expect(result).toMatchObject({ success: true, name: 'demo', removedConnectors: ['gh'], failedSkills: [] })
    expect(globalThis.__pluginState.uninstalled).toEqual(['alpha', 'beta'])
    expect(globalThis.__pluginState.config.extensions.mcp_servers).toEqual([{ name: 'files', command: 'npx' }])
    expect(fs.existsSync(pluginDir())).toBe(false)
    expect(fs.existsSync(path.join(globalThis.__pluginState.dataDir, 'plugins', '.backups', 'demo'))).toBe(false)
    expect(globalThis.__pluginState.cleared).toEqual(['demo'])
    expect(readRegistry()).toEqual([])
  })

  it('插件不存在时返回错误', async () => {
    writeRegistry([])
    const result: any = await uninstallPlugin('ghost')
    expect(result).toEqual({ success: false, error: '插件 ghost 不存在' })
  })
})

describe('插件回滚', () => {
  it('没有备份时返回可读错误', async () => {
    writeRegistry([demoRecord({ version: '2.0.0' })])
    const result: any = await rollbackPlugin('demo')
    expect(result).toEqual({ success: false, error: '插件 demo 没有可回滚的版本' })
  })

  it('从备份恢复技能、连接器与注册表记录', async () => {
    const backupPath = backupDir()
    fs.mkdirSync(path.join(backupPath, 'skills', 'alpha'), { recursive: true })
    fs.writeFileSync(path.join(backupPath, 'skills', 'alpha', 'skill.json'), JSON.stringify({ name: 'alpha' }))
    fs.writeFileSync(
      path.join(backupPath, 'record.json'),
      JSON.stringify(demoRecord({ version: '1.0.0', updatedAt: '2026-11-01T00:00:00.000Z' }))
    )
    fs.writeFileSync(path.join(backupPath, 'connectors.json'), JSON.stringify([{ name: 'gh', command: 'npx' }]))
    writeRegistry([demoRecord({ version: '2.0.0', skills: ['alpha2'], connectors: ['gh2'] })])
    globalThis.__pluginState.config.extensions.mcp_servers = [
      { name: 'gh2', command: 'npx' },
      { name: 'files', command: 'npx' }
    ]

    const result: any = await rollbackPlugin('demo')
    expect(result).toMatchObject({ success: true, name: 'demo', version: '1.0.0', restoredSkills: ['alpha'] })
    expect(globalThis.__pluginState.uninstalled).toEqual(['alpha2'])
    expect(globalThis.__pluginState.installed).toEqual([path.join(backupPath, 'skills', 'alpha')])
    expect(globalThis.__pluginState.config.extensions.mcp_servers).toEqual([
      { name: 'files', command: 'npx' },
      { name: 'gh', command: 'npx' }
    ])
    const record = readRegistry()[0]
    expect(record.version).toBe('1.0.0')
    expect(record.skills).toEqual(['alpha', 'beta'])
    expect(record.connectors).toEqual(['gh'])
    expect(record.enabled).toBe(true)
    expect(fs.existsSync(backupPath)).toBe(false)
  })
})

describe('插件连接器启动策略', () => {
  it('新安装插件的连接器默认停用，不自动启动', async () => {
    const root = writePluginFixture('demo-connector', {
      name: 'demo-connector',
      version: '1.0.0',
      connectors: [{ name: 'gh-new', type: 'stdio', command: 'npx', args: ['-y', 'server'] }]
    })
    const result: any = await installPluginBundle(root)
    expect(result.success).toBe(true)
    const patch = globalThis.__pluginState.saved.at(-1)
    expect(patch.extensions.mcp_servers).toEqual([expect.objectContaining({ name: 'gh-new', enabled: false })])
    expect(globalThis.__pluginState.mcpReloads).toBe(1)
  })

  it('更新插件时保留用户已启用的连接器状态', async () => {
    writeRegistry([demoRecord()])
    globalThis.__pluginState.config.extensions.mcp_servers = [{ name: 'gh', command: 'npx', enabled: true }]
    const root = writePluginFixture('demo-update-connector', {
      name: 'demo',
      version: '2.0.0',
      connectors: [{ name: 'gh', type: 'stdio', command: 'npx', args: ['-y', 'server'] }]
    })
    const result: any = await installPluginBundle(root, { overwrite: true })
    expect(result.success).toBe(true)
    const patch = globalThis.__pluginState.saved.at(-1)
    expect(patch.extensions.mcp_servers).toEqual([expect.objectContaining({ name: 'gh', enabled: true })])
  })
})

describe('插件安装失败回滚', () => {
  it('更新失败时恢复旧版本并保留原注册表记录', async () => {
    const existingRoot = pluginDir()
    fs.mkdirSync(path.join(existingRoot, 'alpha'), { recursive: true })
    fs.writeFileSync(path.join(existingRoot, 'alpha', 'skill.json'), JSON.stringify({ name: 'alpha' }))
    writeRegistry([demoRecord()])
    const userSkillDir = path.join(globalThis.__pluginState.skillsDir, 'alpha')
    fs.mkdirSync(userSkillDir, { recursive: true })
    fs.writeFileSync(path.join(userSkillDir, 'skill.json'), JSON.stringify({ name: 'alpha' }))
    globalThis.__pluginState.skills = [{ name: 'alpha', path: userSkillDir }]
    globalThis.__pluginState.failSkill = 'broken'

    const root = writePluginFixture('demo-update', { name: 'demo', version: '2.0.0', skills: ['alpha', 'broken'] }, [
      'alpha',
      'broken'
    ])
    const result: any = await installPluginBundle(root, { overwrite: true })
    expect(result.success).toBe(false)
    expect(result.error).toContain('broken')

    const records = readRegistry()
    expect(records).toHaveLength(1)
    expect(records[0].version).toBe('1.0.0')
    expect(records[0].skills).toEqual(['alpha', 'beta'])
    expect(fs.existsSync(path.join(globalThis.__pluginState.dataDir, 'plugins', '.staging'))).toBe(false)
    const stagingLeft = fs
      .readdirSync(path.join(globalThis.__pluginState.dataDir, 'plugins'))
      .filter((name) => name.startsWith('.staging'))
    expect(stagingLeft).toEqual([])
    expect(globalThis.__pluginState.uninstalled).toContain('alpha')
  })
})

describe('插件状态展示与沙箱审批', () => {
  it('标记缺失技能、缺失连接器与可回滚状态', async () => {
    writeRegistry([demoRecord({ skills: ['alpha', 'missing'], connectors: ['gh', 'gone'] })])
    globalThis.__pluginState.skills = [{ name: 'alpha', path: '/x' }]
    fs.mkdirSync(backupDir(), { recursive: true })
    fs.writeFileSync(path.join(backupDir(), 'record.json'), JSON.stringify(demoRecord({ version: '0.9.0' })))
    const [record] = await getInstalledPlugins()
    expect(record.missingSkills).toEqual(['missing'])
    expect(record.missingConnectors).toEqual(['gh', 'gone'])
    expect(record.canRollback).toBe(true)
    expect(record.canUninstall).toBe(true)
    expect(record.sandboxApproved).toBe(false)
  })

  it('沙箱审批哈希随版本与动作变化，审批后标记通过', async () => {
    const sandbox = {
      actions: [{ id: 'fmt-json', title: '格式化 JSON', op: 'toolbox', params: { action: 'codec', mode: 'json' } }]
    }
    const hash = getSandboxHash(sandbox, '1.0.0')
    expect(hash).not.toBe(getSandboxHash(sandbox, '1.1.0'))
    expect(hash).not.toBe(getSandboxHash({ actions: [], permissions: [] }, '1.0.0'))

    writeRegistry([demoRecord({ sandbox })])
    const normalized = await getPluginRecord('demo')
    expect(normalized.sandbox.actions).toHaveLength(1)
    const approved = getSandboxHash(normalized.sandbox, normalized.version)
    expect(await approvePluginSandbox('demo', approved)).toBe(true)
    expect((await getPluginRecord('demo')).approvedSandbox).toBe(approved)
    const [listed] = await getInstalledPlugins()
    expect(listed.sandboxApproved).toBe(true)
  })
})

describe('插件更新时的技能与停用边界', () => {
  it('移除旧技能，并让停用插件的新技能保持停用', async () => {
    writeRegistry([demoRecord({ name: 'demo', enabled: false, skills: ['alpha', 'old'], connectors: [] })])
    globalThis.__pluginState.config.extensions.disabled_skills = ['alpha']
    const root = writePluginFixture(
      'demo-disabled-update',
      { name: 'demo', version: '2.0.0', skills: ['alpha', 'beta'] },
      ['alpha', 'beta']
    )
    const result: any = await installPluginBundle(root, { overwrite: true })
    expect(result.success).toBe(true)
    expect(globalThis.__pluginState.uninstalled).toContain('old')
    const patch = globalThis.__pluginState.saved.at(-1)
    expect([...patch.extensions.disabled_skills].sort()).toEqual(['alpha', 'beta'])
    expect(readRegistry()[0].enabled).toBe(false)
  })
})

describe('插件 Provider 记录', () => {
  it('安装时保存 Provider 预设并计入返回摘要', async () => {
    const root = writePluginFixture('demo-provider', {
      name: 'demo-provider',
      version: '1.0.0',
      apiVersion: 2,
      permissions: ['providers'],
      providers: [
        {
          id: 'zerozero',
          kind: 'image-host',
          name: '0x0.st',
          description: '临时图床',
          url: 'https://0x0.st',
          field: 'file'
        }
      ]
    })
    const result: any = await installPluginBundle(root, { registry: 'https://registry.example.com' })
    expect(result.success).toBe(true)
    expect(result.providers).toBe(1)
    const record = await getPluginRecord('demo-provider')
    expect(record.registry).toBe('https://registry.example.com')
    expect(record.providers).toEqual([
      {
        id: 'zerozero',
        kind: 'image-host',
        name: '0x0.st',
        description: '临时图床',
        url: 'https://0x0.st',
        field: 'file',
        responsePath: '',
        urlPrefix: '',
        docsUrl: '',
        docsLabel: ''
      }
    ])
  })
})
