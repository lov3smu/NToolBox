import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { listCapabilities } from '../../../shared/capabilities'

const mocks = vi.hoisted(() => ({
  executeSkill: vi.fn(async () => ({ success: true, content: 'skill-ok', metadata: { from: 'skill' } })),
  runInlineAi: vi.fn(async () => ({ success: true, content: 'ai-ok', model: 'mock-model' })),
  getConfig: vi.fn(() => ({}))
}))

vi.mock('../../utils/index', () => ({
  log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}))

vi.mock('../extensions/skills', () => ({ executeSkill: mocks.executeSkill }))
vi.mock('../ai/inline', () => ({ runInlineAi: mocks.runInlineAi }))
vi.mock('../config', async (importOriginal) => ({
  ...(await importOriginal()),
  getConfig: mocks.getConfig
}))

const { CLI_COMMANDS, normalizeCliCommand, resolveToolPath, startCliServer, stopCliServer } =
  await import('./cliServer')

describe('CLI 命令归一化', () => {
  it('codec 默认编码并可切换解码', () => {
    expect(normalizeCliCommand('codec', { mode: 'base64', text: 'hello' })).toEqual({
      ok: true,
      kind: 'skill',
      skill: 'toolbox',
      params: { action: 'codec', mode: 'base64', direction: 'encode', text: 'hello' }
    })
    const decoded = normalizeCliCommand('codec', { mode: 'base64', direction: 'decode', text: 'aGVsbG8=' })
    expect(decoded.params.direction).toBe('decode')
    expect(normalizeCliCommand('codec', { mode: 'base64', direction: 'flip', text: 'x' }).ok).toBe(false)
    expect(normalizeCliCommand('codec', { mode: 'base64', text: '   ' }).ok).toBe(false)
  })

  it('db 子命令映射到只读技能', () => {
    expect(normalizeCliCommand('db', { action: 'databases', connection: 'local' })).toMatchObject({
      ok: true,
      skill: 'db-query',
      params: { action: 'list_databases', connection_name: 'local' }
    })
    expect(
      normalizeCliCommand('db', { action: 'query', connection: 'local', sql: 'SELECT 1', limit: 10 })
    ).toMatchObject({
      skill: 'db-query',
      params: { action: 'execute', sql: 'SELECT 1', limit: 10 }
    })
    expect(normalizeCliCommand('db', { action: 'schema', connection: 'local', table: 'users' })).toMatchObject({
      ok: true,
      skill: 'db-schema',
      params: { action: 'describe', table_name: 'users' }
    })
    expect(
      normalizeCliCommand('db', { action: 'schema', connection: 'local', table: 'users', schema_action: 'show_create' })
        .params.action
    ).toBe('show_create')
    expect(normalizeCliCommand('db', { action: 'drop', connection: 'local' }).ok).toBe(false)
    expect(normalizeCliCommand('db', { action: 'query', connection: 'local' }).ok).toBe(false)
  })

  it('sql-template 归一化到 sql-script 模板动作', () => {
    expect(normalizeCliCommand('sql-template', { action: 'list', status: 'active', query: '冻结' })).toEqual({
      ok: true,
      kind: 'skill',
      skill: 'sql-script',
      params: { action: 'template', template_action: 'list', status: 'active', query: '冻结' }
    })
    expect(normalizeCliCommand('sql-template', { action: 'list' })).toEqual({
      ok: true,
      kind: 'skill',
      skill: 'sql-script',
      params: { action: 'template', template_action: 'list' }
    })
    expect(
      normalizeCliCommand('sql-template', {
        action: 'generate',
        id: 'tpl_abc123',
        intent: '冻结用户 42',
        values: { 用户ID: '42' },
        allow_draft: true
      })
    ).toEqual({
      ok: true,
      kind: 'skill',
      skill: 'sql-script',
      params: {
        action: 'template',
        template_action: 'generate',
        template_id: 'tpl_abc123',
        intent: '冻结用户 42',
        template_values: { 用户ID: '42' },
        allow_draft: true
      }
    })
    expect(normalizeCliCommand('sql-template', { action: 'generate' }).ok).toBe(false)
    expect(normalizeCliCommand('sql-template', { action: 'learn' }).ok).toBe(false)
    expect(normalizeCliCommand('sql-template', {}).ok).toBe(false)
  })

  it('db export 归一化为只读导出命令', () => {
    expect(normalizeCliCommand('db', { action: 'export', connection: 'local', table: 'users', out: '-' })).toEqual({
      ok: true,
      kind: 'db-export',
      params: {
        connection_name: 'local',
        table_name: 'users',
        out: '-',
        format: 'csv',
        header: true,
        overwrite: false
      }
    })
    expect(
      normalizeCliCommand('db', {
        action: 'export',
        connection: 'local',
        database: 'shop',
        table: 'users',
        out: 'users.csv',
        format: 'sql',
        delimiter: ';',
        encoding: 'utf8bom',
        max_rows: 100,
        header: false,
        overwrite: true
      })
    ).toMatchObject({
      ok: true,
      kind: 'db-export',
      params: {
        database: 'shop',
        format: 'sql',
        delimiter: ';',
        encoding: 'utf8bom',
        max_rows: 100,
        header: false,
        overwrite: true
      }
    })
    expect(normalizeCliCommand('db', { action: 'export', connection: 'local', out: '-' }).ok).toBe(false)
    expect(normalizeCliCommand('db', { action: 'export', connection: 'local', table: 'users' }).ok).toBe(false)
    expect(
      normalizeCliCommand('db', { action: 'export', connection: 'local', table: 'users', out: '-', format: 'xlsx' }).ok
    ).toBe(false)
  })

  it('recipe 归一化与最小校验', () => {
    expect(normalizeCliCommand('recipe', { action: 'list' })).toEqual({ ok: true, kind: 'recipe-list' })
    expect(
      normalizeCliCommand('recipe', {
        action: 'steps',
        steps: [{ type: 'text', operation: 'upper' }],
        text: 'hello'
      })
    ).toEqual({
      ok: true,
      kind: 'recipe-steps',
      steps: [{ type: 'text', operation: 'upper' }],
      text: 'hello'
    })
    expect(normalizeCliCommand('recipe', { action: 'steps', steps: [] }).ok).toBe(false)
    expect(normalizeCliCommand('recipe', { action: 'run', name: '大写', text: 'x' })).toMatchObject({
      ok: true,
      kind: 'recipe-run',
      name: '大写'
    })
    expect(normalizeCliCommand('recipe', { action: 'run' }).ok).toBe(false)
    expect(normalizeCliCommand('recipe', { action: 'drop' }).ok).toBe(false)
    expect(CLI_COMMANDS).toContain('recipe')
  })

  it('ai 与 open 的最小校验', () => {
    expect(normalizeCliCommand('ai', { action: 'polish', text: 'hello' })).toEqual({
      ok: true,
      kind: 'ai',
      action: 'polish',
      text: 'hello'
    })
    expect(normalizeCliCommand('open', { target: '数据库客户端' })).toEqual({
      ok: true,
      kind: 'open',
      path: '/database'
    })
    expect(normalizeCliCommand('open', { target: 'chat' })).toMatchObject({ ok: true, path: '/chat' })
    expect(normalizeCliCommand('open', { target: '不存在的工具' }).ok).toBe(false)
    expect(normalizeCliCommand('nope', {}).ok).toBe(false)
  })

  it('开发工具能力命令归一化到 toolbox 技能', () => {
    expect(normalizeCliCommand('jwt', { token: 'a.b.c', secret: 's' })).toEqual({
      ok: true,
      kind: 'skill',
      skill: 'toolbox',
      params: { action: 'jwt', token: 'a.b.c', secret: 's' }
    })
    expect(normalizeCliCommand('jwt', { token: '' }).ok).toBe(false)
    expect(normalizeCliCommand('hash', { text: 'hello', algorithm: 'SHA-256', output: 'base64' })).toEqual({
      ok: true,
      kind: 'skill',
      skill: 'toolbox',
      params: { action: 'hash', text: 'hello', algorithm: 'sha256', output: 'base64' }
    })
    expect(normalizeCliCommand('hash', { text: 'hello', algorithm: 'md5' }).ok).toBe(false)
    expect(normalizeCliCommand('uuid', { format: 'ulid', count: 3, uppercase: true })).toEqual({
      ok: true,
      kind: 'skill',
      skill: 'toolbox',
      params: { action: 'uuid', format: 'ulid', count: 3, uppercase: true }
    })
    expect(normalizeCliCommand('uuid', { count: 0 }).ok).toBe(false)
    expect(normalizeCliCommand('color', { color: '#3366ff' })).toEqual({
      ok: true,
      kind: 'skill',
      skill: 'toolbox',
      params: { action: 'color', color: '#3366ff' }
    })
    expect(normalizeCliCommand('color', { color: '' }).ok).toBe(false)
    expect(
      normalizeCliCommand('css', {
        css_kind: 'glass',
        color: '#ffffff',
        blur: 18,
        glass_opacity: 16,
        radius: 16,
        inset: false
      })
    ).toEqual({
      ok: true,
      kind: 'skill',
      skill: 'toolbox',
      params: {
        action: 'css',
        css_kind: 'glass',
        color: '#ffffff',
        blur: 18,
        glass_opacity: 16,
        radius: 16,
        inset: false
      }
    })
    expect(normalizeCliCommand('css', { css_kind: 'bad' }).ok).toBe(false)
    expect(normalizeCliCommand('css', { css_kind: 'gradient', angle: 'abc' }).ok).toBe(false)
  })

  it('网络诊断能力命令归一化到 network-diagnostics 技能', () => {
    expect(normalizeCliCommand('dns', { host: 'Example.COM', type: 'mx' })).toEqual({
      ok: true,
      kind: 'skill',
      skill: 'network-diagnostics',
      params: { action: 'dns', host: 'example.com', type: 'MX' }
    })
    expect(normalizeCliCommand('dns', { host: 'bad host' }).ok).toBe(false)
    expect(normalizeCliCommand('dns', { host: 'example.com', type: 'SOA' }).ok).toBe(false)

    expect(normalizeCliCommand('port-probe', { host: 'example.com', port: 443, timeout_ms: 2000 })).toEqual({
      ok: true,
      kind: 'skill',
      skill: 'network-diagnostics',
      params: { action: 'port', host: 'example.com', port: 443, timeout_ms: 2000 }
    })
    expect(normalizeCliCommand('port-probe', { host: 'example.com', port: 0 }).ok).toBe(false)
    expect(normalizeCliCommand('port-probe', { host: 'example.com', port: 443, timeout_ms: 100 }).ok).toBe(false)

    expect(normalizeCliCommand('headers', { url: 'https://example.com', method: 'head' })).toEqual({
      ok: true,
      kind: 'skill',
      skill: 'network-diagnostics',
      params: { action: 'headers', url: 'https://example.com/', method: 'HEAD' }
    })
    expect(normalizeCliCommand('headers', { url: 'ftp://example.com' }).ok).toBe(false)
    expect(normalizeCliCommand('headers', { url: 'https://example.com', method: 'POST' }).ok).toBe(false)
  })

  it('resolveToolPath 只返回已知路径', () => {
    expect(resolveToolPath('/chat')).toBe('/chat')
    expect(resolveToolPath('AI助手')).toBe('/chat')
    expect(resolveToolPath('/unknown')).toBe('')
    expect(CLI_COMMANDS).toContain('codec')
  })

  it('能力命令由共享能力清单驱动', () => {
    const commands = listCapabilities().flatMap((capability) =>
      capability.surfaces.cli ? [capability.surfaces.cli.command] : []
    )
    expect(CLI_COMMANDS.filter((command) => commands.includes(command))).toEqual(commands)
    const examples: Record<string, any> = {
      codec: { mode: 'base64', text: 'x' },
      text: { operation: 'upper', text: 'x' },
      regex: { pattern: 'a', text: 'a' },
      diff: { left: 'a', right: 'b' },
      timestamp: { timestamp: 1 },
      json: { text: '{}' },
      jwt: { token: 'a.b.c' },
      hash: { text: 'hello' },
      uuid: { format: 'uuid', count: 2 },
      color: { color: '#3366ff' },
      css: { css_kind: 'glass', color: '#ffffff' },
      dns: { host: 'example.com', type: 'A' },
      'port-probe': { host: 'example.com', port: 443 },
      headers: { url: 'https://example.com' }
    }
    for (const command of commands) {
      const input = examples[command]
      if (!input) continue
      const normalized = normalizeCliCommand(command, input)
      expect(normalized.ok, command).toBe(true)
      expect(normalized.kind, command).toBe('skill')
    }
    expect(normalizeCliCommand('yaml', { yaml_string: 'a: 1' }).ok).toBe(false)
  })

  it('禁用模块后能力命令不可用', () => {
    mocks.getConfig.mockReturnValueOnce({ app: { disabled_modules: ['codec'] } })
    expect(normalizeCliCommand('codec', { mode: 'base64', text: 'x' }).ok).toBe(false)
  })
})

describe('CLI 伴生服务', () => {
  let serviceDir = ''
  let endpoint = null
  let token = ''

  const rpc = (payload, headers = {}) =>
    fetch(endpoint.rpcUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...headers },
      body: JSON.stringify(payload)
    })

  beforeAll(async () => {
    serviceDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ntb-cli-test-'))
    await startCliServer({ serviceDir, version: '9.9.9' })
    const serviceFile = path.join(serviceDir, `ntoolbox-cli-${process.pid}.json`)
    const info = JSON.parse(fs.readFileSync(serviceFile, 'utf8'))
    endpoint = { rpcUrl: info.rpcUrl, pid: info.pid }
    token = info.token
  })

  afterAll(() => {
    stopCliServer()
    fs.rmSync(serviceDir, { recursive: true, force: true })
  })

  it('服务文件包含本机地址与 token，且权限受限', () => {
    const serviceFile = path.join(serviceDir, `ntoolbox-cli-${process.pid}.json`)
    const info = JSON.parse(fs.readFileSync(serviceFile, 'utf8'))
    expect(info.rpcUrl).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/rpc$/)
    expect(info.token).toMatch(/^[0-9a-f]{64}$/)
    expect(info.pid).toBe(process.pid)
    expect(info.version).toBe('9.9.9')
    if (process.platform !== 'win32') {
      expect(fs.statSync(serviceFile).mode & 0o777).toBe(0o600)
    }
  })

  it('status 返回版本、PID 与命令列表', async () => {
    const response = await rpc({ cmd: 'status' })
    const data = await response.json()
    expect(response.status).toBe(200)
    expect(data.ok).toBe(true)
    expect(data.metadata).toMatchObject({ version: '9.9.9', pid: process.pid })
    expect(data.metadata.commands).toContain('codec')
    expect(data.metadata.aiActions).toContain('polish')
    expect(data.metadata.capabilities).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'codec',
          command: 'codec',
          usage: expect.stringContaining('codec <')
        })
      ])
    )
    expect(JSON.stringify(data)).not.toContain(token)
  })

  it('技能命令交给 skills 服务执行', async () => {
    const response = await rpc({ cmd: 'codec', args: { mode: 'base64', text: 'hello' } })
    const data = await response.json()
    expect(data).toEqual({ ok: true, content: 'skill-ok', metadata: { from: 'skill' } })
    expect(mocks.executeSkill).toHaveBeenCalledWith('toolbox', {
      action: 'codec',
      mode: 'base64',
      direction: 'encode',
      text: 'hello'
    })
  })

  it('技能用 content 报告错误时保留原始信息', async () => {
    mocks.executeSkill.mockResolvedValueOnce({
      success: false,
      content: '执行SQL失败：表不存在',
      metadata: { reason: 'query' }
    })
    const response = await rpc({ cmd: 'codec', args: { mode: 'base64', text: 'x' } })
    const data = await response.json()
    expect(data).toEqual({ ok: false, error: '执行SQL失败：表不存在' })
  })

  it('AI 命令走就地 AI 服务', async () => {
    const response = await rpc({ cmd: 'ai', args: { action: 'summarize', text: '很长的内容' } })
    const data = await response.json()
    expect(data).toMatchObject({ ok: true, content: 'ai-ok' })
    expect(mocks.runInlineAi).toHaveBeenCalledWith({ action: 'summarize', text: '很长的内容' })
  })

  it('recipe 列表与运行使用配置中的 Recipe', async () => {
    mocks.getConfig.mockReturnValue({
      recipes: [
        {
          id: 'recipe-upper',
          name: '转大写',
          steps: [{ type: 'text', operation: 'upper' }],
          createdAt: 1,
          updatedAt: 1
        }
      ]
    })

    const list = await rpc({ cmd: 'recipe', args: { action: 'list' } })
    const listData = await list.json()
    expect(listData.ok).toBe(true)
    expect(listData.metadata.recipes[0]).toMatchObject({ id: 'recipe-upper', name: '转大写' })
    expect(listData.content).toContain('转大写')

    const run = await rpc({ cmd: 'recipe', args: { action: 'run', name: '转大写', text: 'hello' } })
    const runData = await run.json()
    expect(runData).toMatchObject({ ok: true, content: 'HELLO' })
    expect(runData.metadata.recipe).toEqual({ id: 'recipe-upper', name: '转大写' })

    const missing = await rpc({ cmd: 'recipe', args: { action: 'run', name: '不存在', text: 'x' } })
    expect((await missing.json()).ok).toBe(false)
  })

  it('recipe steps 直接运行步骤数组', async () => {
    mocks.getConfig.mockReturnValue({ recipes: [] })
    const response = await rpc({
      cmd: 'recipe',
      args: {
        action: 'steps',
        steps: [
          { type: 'text', operation: 'upper' },
          { type: 'codec', mode: 'base64', direction: 'encode' }
        ],
        text: 'hi'
      }
    })
    const data = await response.json()
    expect(data.ok).toBe(true)
    expect(data.content).toBe('SEk=')
    expect(data.metadata.steps).toHaveLength(2)
  })

  it('缺少 token、跨源请求与错误路径都会被拒绝', async () => {
    const unauthorized = await fetch(endpoint.rpcUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cmd: 'status' })
    })
    expect(unauthorized.status).toBe(401)

    const crossOrigin = await rpc({ cmd: 'status' }, { Origin: 'http://evil.example' })
    expect(crossOrigin.status).toBe(403)

    const notFound = await fetch(endpoint.rpcUrl.replace('/rpc', '/other'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: '{}'
    })
    expect(notFound.status).toBe(404)

    const wrongType = await rpc({ cmd: 'status' }, { 'Content-Type': 'text/plain' })
    expect(wrongType.status).toBe(415)

    const unknown = await rpc({ cmd: 'stream-config' })
    expect(unknown.status).toBe(400)
    const unknownData = await unknown.json()
    expect(unknownData.ok).toBe(false)
  })

  it('stopCliServer 移除服务文件', () => {
    const serviceFile = path.join(serviceDir, `ntoolbox-cli-${process.pid}.json`)
    expect(fs.existsSync(serviceFile)).toBe(true)
    stopCliServer()
    expect(fs.existsSync(serviceFile)).toBe(false)
  })
})

describe('CLI 服务文件写入安全', () => {
  it('不会跟随临时目录中预置的同名符号链接', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ntb-cli-safe-'))
    const target = path.join(dir, 'target.txt')
    const link = path.join(dir, `ntoolbox-cli-${process.pid}.json`)
    fs.writeFileSync(target, 'do-not-touch')
    try {
      fs.symlinkSync(target, link)
    } catch {
      fs.rmSync(dir, { recursive: true, force: true })
      return
    }

    await startCliServer({ serviceDir: dir, version: '1.0.0' })
    expect(fs.readFileSync(target, 'utf8')).toBe('do-not-touch')
    expect(fs.lstatSync(link).isSymbolicLink()).toBe(false)
    expect(JSON.parse(fs.readFileSync(link, 'utf8')).pid).toBe(process.pid)
    stopCliServer()
    fs.rmSync(dir, { recursive: true, force: true })
  })
})
