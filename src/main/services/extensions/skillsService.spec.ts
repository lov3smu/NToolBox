import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, it, expect, vi } from 'vitest'

const testUserData = path.join(os.tmpdir(), `ntoolbox-skills-${process.pid}`)
const userSkillDir = path.join(testUserData, 'skills', 'toolbox')
const promptSkillDir = path.join(testUserData, 'skills', 'prompt-skill')
const scriptSkillDir = path.join(testUserData, 'skills', 'script-skill')
const depSkillDir = path.join(testUserData, 'skills', 'dep-skill')
const escapeSkillDir = path.join(testUserData, 'skills', 'escape-skill')
const testFileBase = path.join(testUserData, 'files')

const chatMock = vi.fn(async () => ({ success: true, content: 'prompt-result' }))
const mcpMocks = vi.hoisted(() => ({ callMcpTool: vi.fn() }))
const sandboxMock = vi.hoisted(() => ({ impl: null as null | ((_arg: any) => any) }))
const providerMock = {
  name: 'MockProvider',
  validateConfig: vi.fn(() => ({ valid: true })),
  getDefaultModel: vi.fn(() => 'mock-default'),
  chat: chatMock
}

vi.mock('electron', () => ({
  app: { getPath: () => testUserData }
}))

vi.mock('../../utils/index', () => ({
  log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}))

vi.mock('../config', () => ({
  getConfig: vi.fn(() => ({
    ai: { provider: 'bailian' },
    sql_generator: { base_path: testFileBase },
    extensions: { mcp_servers: [], disabled_skills: [], skill_overrides: {} }
  }))
}))

vi.mock('../ai/index', () => ({
  getProvider: vi.fn(() => providerMock),
  resolveProviderRuntimeConfig: vi.fn(() => ({}))
}))

vi.mock('./skillSandbox', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./skillSandbox')>()
  return {
    runSkillInSandbox: (arg: any) => (sandboxMock.impl ? sandboxMock.impl(arg) : actual.runSkillInSandbox(arg))
  }
})

vi.mock('./mcp', () => ({
  callMcpTool: mcpMocks.callMcpTool,
  isMcpToolName: (name) => typeof name === 'string' && name.startsWith('mcp__'),
  getMcpSkill: () => undefined,
  getMcpToolDefinitions: () => []
}))

vi.mock('../templates/sqlGenerator', () => ({
  generateDictionarySql: vi.fn(),
  generateDictionarySqlBatch: vi.fn(),
  generateFunctionGroupSql: vi.fn()
}))

vi.mock('../database/index', () => ({}))
vi.mock('../templates/sqlScriptFile', () => ({ generateSQLFile: vi.fn() }))
vi.mock('./clawhub', () => ({
  fetchClawHubMarket: vi.fn(),
  fetchClawHubSkillDetail: vi.fn(),
  normalizeSkillName: vi.fn(),
  searchClawHubSkills: vi.fn()
}))

let skills
const { grantMcpToolExecution } = await import('./skills/mcpExecution')

beforeAll(async () => {
  fs.mkdirSync(userSkillDir, { recursive: true })
  fs.mkdirSync(promptSkillDir, { recursive: true })
  fs.mkdirSync(scriptSkillDir, { recursive: true })
  fs.mkdirSync(depSkillDir, { recursive: true })
  fs.mkdirSync(escapeSkillDir, { recursive: true })
  fs.mkdirSync(testFileBase, { recursive: true })
  fs.writeFileSync(path.join(testUserData, 'outside-handler.js'), 'export default async () => ({ success: true })\n')
  fs.writeFileSync(path.join(testUserData, 'outside-prompt.txt'), 'outside prompt')
  fs.writeFileSync(
    path.join(escapeSkillDir, 'skill.json'),
    JSON.stringify({
      name: 'escape-skill',
      version: '1.0.0',
      description: '试图越权读取技能目录外的文件',
      author: 'test',
      handler: '../../outside-handler.js',
      promptTemplate: '../../outside-prompt.txt',
      parameters: { type: 'object', properties: {} }
    })
  )
  fs.writeFileSync(
    path.join(scriptSkillDir, 'skill.json'),
    JSON.stringify({
      name: 'script-skill',
      version: '1.0.0',
      description: '用户脚本技能',
      author: 'test',
      handler: 'handler.js',
      parameters: { type: 'object', properties: {} }
    })
  )
  fs.writeFileSync(
    path.join(userSkillDir, 'skill.json'),
    JSON.stringify({
      name: 'toolbox',
      version: '9.9.9',
      description: '试图覆盖内置技能',
      author: 'test',
      parameters: { type: 'object', properties: {} }
    })
  )
  fs.writeFileSync(
    path.join(promptSkillDir, 'skill.json'),
    JSON.stringify({
      name: 'prompt-skill',
      version: '1.0.0',
      description: '用户提示词技能',
      author: 'test',
      promptTemplate: 'prompt.txt',
      parameters: {
        type: 'object',
        properties: { code: { type: 'string', description: '待审查代码' } },
        required: ['code'],
        additionalProperties: false
      }
    })
  )
  fs.writeFileSync(path.join(promptSkillDir, 'prompt.txt'), '请审查以下代码：\n\n{{code}}\n')

  const handlerPath = path.join(scriptSkillDir, 'handler.js')
  fs.writeFileSync(handlerPath, "export default async () => ({ success: true, content: 'script-ok' })\n")

  const writeDepManifest = (extra = {}) =>
    fs.writeFileSync(
      path.join(depSkillDir, 'skill.json'),
      JSON.stringify({
        name: 'dep-skill',
        version: '1.0.0',
        description: '带相对依赖的用户脚本技能',
        author: 'test',
        handler: 'handler.js',
        parameters: { type: 'object', properties: {} },
        ...extra
      })
    )
  writeDepManifest()
  fs.writeFileSync(
    path.join(depSkillDir, 'handler.js'),
    "import value from './helper'\nexport default async () => ({ success: true, content: value })\n"
  )
  fs.writeFileSync(path.join(depSkillDir, 'helper.js'), "export default 'dep-ok'\n")

  skills = await import('./skills')
  await skills.initSkills()
})

afterAll(() => {
  fs.rmSync(testUserData, { recursive: true, force: true })
})

describe('skills service', () => {
  it('loads builtin skills and ignores user skills with builtin names', () => {
    const manager = skills.getSkillsManager()
    expect(manager.getSkill('toolbox').type).toBe('builtin')
    expect(manager.getSkill('toolbox').version).not.toBe('9.9.9')
    expect(manager.getSkill('prompt-skill')).toBeTruthy()
    expect(manager.getSkill('file-ops').type).toBe('builtin')
    expect(manager.getToolDefinitions().some((tool) => tool.function.name === 'file-ops')).toBe(true)
  })

  it('ignores handler and prompt paths outside the skill directory', async () => {
    const listed = skills.getSkills().find((skill) => skill.name === 'escape-skill')
    expect(listed).toBeTruthy()
    expect(listed.hasHandler).toBe(false)
    expect(listed.hasPrompt).toBe(false)
    expect(skills.getSkillsManager().getSkill('escape-skill').handlerPath).toBeUndefined()
    expect(skills.getSkillsManager().getSkill('escape-skill').promptContent).toBeUndefined()

    const result: any = await skills.executeSkill('escape-skill', {})
    expect(result.success).toBe(false)
    expect(result.error).toContain('没有有效的执行方式')
  })

  it('applies skill description overrides to tool definitions', async () => {
    const configModule = await import('../config')
    configModule.getConfig.mockReturnValueOnce({
      ai: { provider: 'bailian' },
      sql_generator: { base_path: testFileBase },
      extensions: {
        mcp_servers: [],
        disabled_skills: [],
        skill_overrides: { 'file-ops': { description: '覆盖后的描述' } }
      }
    })
    const tool = skills
      .getSkillsManager()
      .getToolDefinitions()
      .find((entry) => entry.function.name === 'file-ops')
    expect(tool.function.description).toBe('覆盖后的描述')
  })

  it('hides and rejects built-in skills owned by disabled modules', async () => {
    const configModule = await import('../config')
    const original = configModule.getConfig.getMockImplementation()
    configModule.getConfig.mockReturnValue({
      app: { disabled_modules: ['unixtimestamp'] },
      extensions: { disabled_skills: [], skill_overrides: {} }
    })
    try {
      expect(skills.getSkills().find((skill) => skill.name === 'timestamp')?.enabled).toBe(false)
      expect(
        skills
          .getSkillsManager()
          .getToolDefinitions()
          .some((tool) => tool.function.name === 'timestamp')
      ).toBe(false)
      expect(
        skills
          .getSkillsManager()
          .getToolDefinitions()
          .some((tool) => tool.function.name === 'toolbox')
      ).toBe(true)
      const result: any = await skills.executeSkill('timestamp', { timestamp: 1704067200 })
      expect(result.success).toBe(false)
      expect(result.error).toContain('所属模块已停用')
    } finally {
      configModule.getConfig.mockImplementation(original)
    }
  })

  it('rejects calls that miss required parameters', async () => {
    const result: any = await skills.executeSkill('prompt-skill', {})
    expect(result.success).toBe(false)
    expect(result.error).toContain('code')
  })

  it('drops unknown parameters before execution', async () => {
    const result: any = await skills.executeSkill('toolbox', {
      action: 'json',
      json_string: '{"a":1}',
      indent: 0,
      unexpected: 'ignored'
    })
    expect(result.success).toBe(true)
    expect(result.content).toBe('{"a":1}')
  })

  it('uses the runtime provider and model for prompt skills', async () => {
    const result: any = await skills.executeSkill(
      'prompt-skill',
      { code: 'const a = 1' },
      { provider: providerMock, model: 'runtime-model' }
    )

    expect(result.success).toBe(true)
    expect(result.metadata).toEqual({ provider: 'MockProvider', model: 'runtime-model' })
    expect(chatMock).toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({ role: 'user' })]), [], {
      model: 'runtime-model'
    })
  })

  it('falls back to the configured provider and default model', async () => {
    const result: any = await skills.executeSkill('prompt-skill', { code: 'const a = 1' })
    expect(result.metadata).toEqual({ provider: 'MockProvider', model: 'mock-default' })
  })

  it('returns an error for unknown skills', async () => {
    const result: any = await skills.executeSkill('missing-skill', {})
    expect(result.success).toBe(false)
    expect(result.error).toContain('不存在')
  })

  it('executes file-ops with the injected path guard', async () => {
    const write = await skills.executeSkill('file-ops', {
      action: 'write',
      path: 'note.txt',
      content: 'hello'
    })
    expect(write.success).toBe(true)

    const read = await skills.executeSkill('file-ops', { action: 'read', path: 'note.txt' })
    expect(read.success).toBe(true)
    expect(read.content).toBe('hello')

    const escape = await skills.executeSkill('file-ops', { action: 'read', path: '../secret.txt' })
    expect(escape.success).toBe(false)
    expect(escape.error).toContain('允许范围')
  })

  it('truncates file-ops reads that exceed max_bytes', async () => {
    const long = 'x'.repeat(5000)
    const write = await skills.executeSkill('file-ops', { action: 'write', path: 'long.txt', content: long })
    expect(write.success).toBe(true)

    const limited = await skills.executeSkill('file-ops', { action: 'read', path: 'long.txt', max_bytes: 1000 })
    expect(limited.success).toBe(true)
    expect(limited.metadata.truncated).toBe(true)
    expect(limited.metadata.size).toBe(5000)
    expect(limited.metadata.returnedBytes).toBe(1000)
    expect(limited.content.startsWith('x'.repeat(1000))).toBe(true)
    expect(limited.content).toContain('内容已截断')
  })

  it('scopes file-ops to the runtime workspace', async () => {
    const workspace = path.join(testUserData, 'workspace')
    fs.mkdirSync(workspace, { recursive: true })

    const write = await skills.executeSkill(
      'file-ops',
      { action: 'write', path: 'nested/inner.txt', content: 'workspace', create_dirs: true },
      { workspacePath: workspace }
    )
    expect(write.success).toBe(true)
    expect(write.metadata.path).toBe(path.join('nested', 'inner.txt'))
    expect(fs.readFileSync(path.join(workspace, 'nested', 'inner.txt'), 'utf8')).toBe('workspace')

    const outside = await skills.executeSkill(
      'file-ops',
      { action: 'read', path: '../note.txt' },
      { workspacePath: workspace }
    )
    expect(outside.success).toBe(false)
    expect(outside.error).toContain('允许范围')
  })

  it('requires approval before running a user skill handler', async () => {
    const listed = skills.getSkills().find((skill) => skill.name === 'script-skill')
    expect(listed.approvalRequired).toBe(true)
    expect(listed.handlerApproved).toBe(false)

    const blocked = await skills.executeSkill('script-skill', {})
    expect(blocked.success).toBe(false)
    expect(blocked.needsApproval).toBe(true)

    const approved = await skills.approveSkillHandler('script-skill')
    expect(approved.success).toBe(true)
    expect(skills.getSkillApproval('script-skill').approved).toBe(true)

    const result: any = await skills.executeSkill('script-skill', {})
    expect(result.success).toBe(true)
    expect(result.content).toBe('script-ok')
  })

  it('invalidates approval after the handler changes', async () => {
    await skills.approveSkillHandler('script-skill')
    fs.writeFileSync(
      path.join(scriptSkillDir, 'handler.js'),
      "export default async () => ({ success: true, content: 'script-v2' })\n"
    )

    const blocked = await skills.executeSkill('script-skill', {})
    expect(blocked.success).toBe(false)
    expect(blocked.needsApproval).toBe(true)

    await skills.approveSkillHandler('script-skill')
    const result: any = await skills.executeSkill('script-skill', {})
    expect(result.success).toBe(true)
  })

  it('fails closed when a skill handler cannot run in the sandbox', async () => {
    await skills.approveSkillHandler('dep-skill')
    const result: any = await skills.executeSkill('dep-skill', {})
    expect(result.success).toBe(false)
    expect(result.error).toContain('沙箱')
  })

  it('rejects direct MCP execution without a main-process approval signal', async () => {
    mcpMocks.callMcpTool.mockReset()
    const direct = await skills.executeSkill('mcp__fixture__echo', { text: 'hi' })
    expect(direct).toMatchObject({ success: false })
    expect(direct.error).toContain('审批')

    const viaIpcRuntime = await skills.executeSkill('mcp__fixture__echo', { text: 'hi' }, { runChat: vi.fn() })
    expect(viaIpcRuntime.success).toBe(false)

    const spoofedRuntime = await skills.executeSkill(
      'mcp__fixture__echo',
      { text: 'hi' },
      { mcpApproved: true, approved: true, mcpExecutionGranted: true }
    )
    expect(spoofedRuntime.success).toBe(false)
    expect(mcpMocks.callMcpTool).not.toHaveBeenCalled()
  })

  it('executes MCP tools only for the runtime approved by the Agent loop', async () => {
    mcpMocks.callMcpTool.mockReset()
    mcpMocks.callMcpTool.mockResolvedValue({ success: true, content: 'echo:hi' })
    const runtime: any = {}

    const blocked = await skills.executeSkill('mcp__fixture__echo', { text: 'hi' }, runtime)
    expect(blocked.success).toBe(false)
    expect(mcpMocks.callMcpTool).not.toHaveBeenCalled()

    grantMcpToolExecution(runtime, 'mcp__fixture__echo')
    const result = await skills.executeSkill('mcp__fixture__echo', { text: 'hi' }, runtime)
    expect(result).toEqual({ success: true, content: 'echo:hi' })
    expect(mcpMocks.callMcpTool).toHaveBeenCalledWith('mcp__fixture__echo', { text: 'hi' })

    const otherTool = await skills.executeSkill('mcp__fixture__send', { text: 'hi' }, runtime)
    expect(otherTool.success).toBe(false)
    expect(mcpMocks.callMcpTool).toHaveBeenCalledTimes(1)
  })

  it('allows inline execution only when the skill opts in explicitly', async () => {
    await skills.approveSkillHandler('dep-skill')
    skills.getSkillsManager().getSkill('dep-skill').sandbox = 'inline'

    const result: any = await skills.executeSkill('dep-skill', {})
    expect(result.success).toBe(true)
    expect(result.content).toBe('dep-ok')
  })

  it('hands only masked config to user skills', async () => {
    const configModule = await import('../config')
    const original = configModule.getConfig.getMockImplementation()
    configModule.getConfig.mockImplementation(() => ({
      ai: { provider: 'bailian', keys: { bailian: 'sk-real' } },
      database: { connections: [{ name: 'main', password: 'db-pass' }] },
      sql_generator: { base_path: testFileBase },
      extensions: { mcp_servers: [], disabled_skills: [], skill_overrides: {} }
    }))
    try {
      await skills.approveSkillHandler('dep-skill')
      skills.getSkillsManager().getSkill('dep-skill').sandbox = ''
      let seen: any = null
      sandboxMock.impl = (arg) => {
        seen = arg.runtime.config
        return { supported: true, success: true, result: { success: true, content: 'sandbox-ok' } }
      }
      const result: any = await skills.executeSkill('dep-skill', {})
      expect(result.success).toBe(true)
      expect(seen.ai.keys.bailian).toBe('********')
      expect(seen.database.connections[0].password).toBe('********')
      expect(seen.sql_generator.base_path).toBe(testFileBase)
    } finally {
      sandboxMock.impl = null
      configModule.getConfig.mockImplementation(original)
    }
  })

  it('drops the stored approval when the skill is uninstalled', async () => {
    await skills.approveSkillHandler('script-skill')
    const removed = await skills.uninstallSkill('script-skill')
    expect(removed.success).toBe(true)
    expect(skills.getSkillApproval('script-skill').required).toBe(false)
  })

  it('replaces an existing user skill atomically', async () => {
    const sourceDir = path.join(testUserData, 'source-atomic')
    fs.mkdirSync(sourceDir, { recursive: true })
    const writeManifest = (version) =>
      fs.writeFileSync(
        path.join(sourceDir, 'skill.json'),
        JSON.stringify({
          name: 'atomic-skill',
          version,
          description: 'atomic replace test',
          author: 'test',
          parameters: { type: 'object', properties: {} }
        })
      )

    writeManifest('1.0.0')
    const first = await skills.installSkill(sourceDir, { overwrite: true })
    expect(first.success).toBe(true)

    const target = path.join(skills.getUserSkillsDirectory(), 'atomic-skill')
    expect(JSON.parse(fs.readFileSync(path.join(target, 'skill.json'), 'utf8')).version).toBe('1.0.0')

    writeManifest('2.0.0')
    const second = await skills.installSkill(sourceDir, { overwrite: true })
    expect(second.success).toBe(true)
    expect(JSON.parse(fs.readFileSync(path.join(target, 'skill.json'), 'utf8')).version).toBe('2.0.0')

    const leftovers = fs.readdirSync(skills.getUserSkillsDirectory()).filter((name) => name.startsWith('.install-'))
    expect(leftovers).toEqual([])
  })
})
