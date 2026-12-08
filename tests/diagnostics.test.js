import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ntb-diagnostics-'))
const logDir = path.join(tempRoot, 'logs')

const configFixture = {
  appearance: { language: 'zh-CN', theme: 'dark', theme_style: 'forest', font_size: 'large' },
  app: { log_level: 'debug' },
  ai: { keys: { bailian: 'sk-live-secret-key', openai: '' } },
  extensions: {
    mcp_servers: [{ name: 'local', command: 'node' }],
    disabled_skills: ['old-skill']
  }
}

const storageFixture = {
  success: true,
  database: { path: '/home/tester/.config/ntoolbox/ntoolbox.db', size: 2048, walSize: 512, shmSize: 32 },
  tables: [
    { name: 'chat_messages', rows: 120, bytes: 900 },
    { name: 'activity_events', rows: 30, bytes: 400 },
    { name: 'drafts', rows: 2, bytes: null }
  ],
  sessions: [],
  generatedAt: 1
}

vi.mock('electron', () => ({
  app: {
    getVersion: () => '1.6.0',
    getPath: () => '/home/tester'
  }
}))

vi.mock('../src/main/utils/index.js', () => ({
  log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}))

vi.mock('../src/main/utils/path.js', () => ({
  getLogDir: () => logDir
}))

vi.mock('../src/main/services/config.js', () => ({
  getConfig: () => configFixture,
  getLastConfigError: () => '配置文件解析失败: /home/tester/.config/ntoolbox/config.json'
}))

vi.mock('../src/main/services/storageStats.js', () => ({
  getStorageStats: vi.fn(async () => storageFixture)
}))

vi.mock('../src/main/services/extensions/skills.js', () => ({
  initSkills: vi.fn(async () => {}),
  getSkills: () => [{ name: 'alpha' }, { name: 'beta' }]
}))

vi.mock('../src/main/services/extensions/plugins.js', () => ({
  getInstalledPlugins: vi.fn(async () => [{ name: 'demo' }])
}))

vi.mock('../src/main/services/i18n.js', () => ({
  t: (key) => key
}))

let shared
let diagnostics

beforeAll(async () => {
  await fs.promises.mkdir(logDir, { recursive: true })
  await fs.promises.writeFile(
    path.join(logDir, 'main.log'),
    [
      'boot ok',
      'loading config from /home/tester/.config/ntoolbox/config.json',
      'request failed: Authorization: Bearer abcdef1234567890',
      'api key sk-live-secret-key rejected'
    ].join('\n'),
    'utf8'
  )
  shared = await import('../src/shared/diagnostics.js')
  diagnostics = await import('../src/main/services/diagnostics.js')
})

afterAll(() => {
  fs.rmSync(tempRoot, { recursive: true, force: true })
})

describe('diagnostics shared builder', () => {
  it('redacts credentials and home directories from free text', () => {
    const text = [
      'Authorization: Bearer abcdef1234567890',
      'api key sk-live-abcdef',
      'github ghp_abcdef12345678',
      'open https://user:passw0rd@example.com/api',
      'password="super-secret"',
      'config at /home/tester/.config/ntoolbox/config.json',
      'windows C:\\Users\\alice\\config.json'
    ].join('\n')

    const redacted = shared.redactDiagnosticText(text, { homeDir: '/home/tester' })
    expect(redacted).not.toContain('abcdef1234567890')
    expect(redacted).not.toContain('sk-live-abcdef')
    expect(redacted).not.toContain('ghp_abcdef12345678')
    expect(redacted).not.toContain('passw0rd')
    expect(redacted).not.toContain('super-secret')
    expect(redacted).not.toContain('/home/tester')
    expect(redacted).toContain('https://user:***@example.com/api')

    const windows = shared.redactDiagnosticText('path C:\\Users\\alice\\config.json', {
      homeDir: 'C:\\Users\\alice'
    })
    expect(windows).not.toContain('alice')
    expect(windows).toContain('~\\config.json')
  })

  it('keeps only the tail of log content', () => {
    const content = Array.from({ length: 300 }, (_, index) => `line-${index}`).join('\n')
    const tail = shared.tailLogLines(content, { maxLines: 50 })
    expect(tail.split('\n')).toHaveLength(50)
    expect(tail).toContain('line-299')
    expect(tail).not.toContain('line-249')

    const capped = shared.tailLogLines('x'.repeat(500), { maxLines: 10, maxChars: 100 })
    expect(capped.length).toBeLessThanOrEqual(102)
    expect(capped.startsWith('…')).toBe(true)
  })

  it('builds a normalized report without secret values', () => {
    const report = shared.buildDiagnosticsReport({
      app: { version: '1.6.0', platform: 'linux', arch: 'x64', electron: '41.0.0' },
      config: configFixture,
      configError: 'parse failed at /home/tester/config.json token=abcdef123',
      storage: storageFixture,
      extensions: { skills: 2, plugins: 1, connectors: 1, disabledSkills: 1, configuredProviders: 1 },
      logTail: 'Authorization: Bearer abcdef1234567890 /home/tester/x',
      homeDir: '/home/tester',
      now: 1800000000000
    })

    expect(report.kind).toBe('ntoolbox-diagnostics')
    expect(report.generatedAt).toBe(1800000000000)
    expect(report.app.locale).toBe('zh-CN')
    expect(report.app.theme).toBe('dark')
    expect(report.app.logLevel).toBe('debug')
    expect(report.config.error).toContain('~')
    expect(report.config.error).not.toContain('abcdef123')
    expect(report.storage.success).toBe(true)
    expect(report.storage.tableCount).toBe(3)
    expect(report.storage.totalRows).toBe(152)
    expect(report.storage.topTables[0]).toEqual({ name: 'chat_messages', rows: 120, bytes: 900 })
    expect(report.storage.topTables.at(-1)).toEqual({ name: 'drafts', rows: 2, bytes: null })
    expect(report.storage).not.toHaveProperty('database')
    expect(report.extensions).toEqual({
      skills: 2,
      plugins: 1,
      connectors: 1,
      disabledSkills: 1,
      configuredProviders: 1
    })
    expect(report.logTail).not.toContain('abcdef1234567890')
    expect(report.logTail).not.toContain('/home/tester')
  })

  it('formats the report as a readable text artifact', () => {
    const report = shared.buildDiagnosticsReport({
      app: { version: '1.6.0', platform: 'linux', arch: 'x64' },
      config: { appearance: {}, app: {} },
      configError: '',
      storage: storageFixture,
      extensions: { skills: 1 },
      logTail: '',
      now: 0
    })
    const text = shared.formatDiagnosticsText(report)
    expect(text).toContain('NToolBox Diagnostics Report v1')
    expect(text).toContain('[app]')
    expect(text).toContain('last_error: none')
    expect(text).toContain('database_bytes: 2.0 KB')
    expect(text).toContain('- chat_messages rows=120 bytes=900')
    expect(text).toContain('configured_ai_providers: 0')
    expect(text).toContain('[log_tail]\n(empty)')
    expect(text).toContain('[self_check]')
    expect(text).toContain('database_integrity: unknown')
    expect(text).toContain('proxy_mode: system')
    expect(text).toContain('mcp_server: unknown')
  })

  it('includes runtime self-check summaries in the report', () => {
    const report = shared.buildDiagnosticsReport({
      app: { version: '1.6.0' },
      config: { appearance: {}, app: {} },
      storage: storageFixture,
      extensions: {},
      checks: {
        databaseIntegrity: 'ok',
        proxyMode: 'manual',
        marketSources: 2,
        mcpServer: 'running',
        mcpPort: 39217,
        cliServer: 'running',
        scheduledTasks: 3
      },
      now: 0
    })
    expect(report.checks).toEqual({
      databaseIntegrity: 'ok',
      proxyMode: 'manual',
      marketSources: 2,
      mcpServer: 'running',
      mcpPort: 39217,
      cliServer: 'running',
      scheduledTasks: 3
    })
    const text = shared.formatDiagnosticsText(report)
    expect(text).toContain('database_integrity: ok')
    expect(text).toContain('proxy_mode: manual')
    expect(text).toContain('market_sources: 2')
    expect(text).toContain('mcp_server: running port=39217')
    expect(text).toContain('cli_server: running')
    expect(text).toContain('scheduled_tasks: 3')
  })
})

describe('diagnostics service', () => {
  it('collects redacted runtime, storage, extension and log summaries', async () => {
    const report = await diagnostics.collectDiagnostics()
    expect(report.app.version).toBe('1.6.0')
    expect(report.app.platform).toBe(process.platform)
    expect(report.config.error).toContain('~')
    expect(report.config.error).not.toContain('/home/tester')
    expect(report.storage.totalRows).toBe(152)
    expect(report.extensions.skills).toBe(2)
    expect(report.extensions.plugins).toBe(1)
    expect(report.extensions.connectors).toBe(1)
    expect(report.extensions.disabledSkills).toBe(1)
    expect(report.extensions.configuredProviders).toBe(1)
    expect(report.logTail).toContain('boot ok')
    expect(report.logTail).not.toContain('abcdef1234567890')
    expect(report.logTail).not.toContain('sk-live-secret-key')
    expect(report.logTail).not.toContain('/home/tester')
  })

  it('exports the report to a text file', async () => {
    const target = path.join(tempRoot, 'diagnostics.txt')
    const result = await diagnostics.exportDiagnostics(target)
    expect(result.success).toBe(true)
    const content = await fs.promises.readFile(target, 'utf8')
    expect(content).toContain('NToolBox Diagnostics Report')
    expect(content).toContain('version: 1.6.0')
    expect(content).toContain('[extensions]')
    expect(content).not.toContain('sk-live-secret-key')
    expect(content).not.toContain('/home/tester')
  })

  it('names exports with a timestamp', () => {
    const name = diagnostics.defaultDiagnosticsFileName(new Date(2026, 11, 7, 8, 9, 10))
    expect(name).toBe('ntoolbox-diagnostics-20261207-080910.txt')
  })
})
