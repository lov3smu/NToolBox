import fs from 'fs'
import os from 'os'
import path from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  configPath: '',
  installDir: '',
  warn: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  debug: vi.fn()
}))

vi.mock('electron', () => ({
  app: { isPackaged: false, getPath: () => state.installDir, isQuitting: false, quit: vi.fn() },
  dialog: { showErrorBox: vi.fn() }
}))

vi.mock('../../utils/path', () => ({
  getConfigPath: () => state.configPath,
  getInstallDir: () => state.installDir
}))

vi.mock('../../utils/index', () => ({
  log: { info: state.info, warn: state.warn, error: state.error, debug: state.debug },
  applyLogLevel: vi.fn()
}))

vi.mock('../../utils/crypto', () => ({
  initCrypto: vi.fn(async () => {}),
  encrypt: (value) => `enc:${Buffer.from(String(value), 'utf8').toString('base64')}`,
  decrypt: (value) =>
    typeof value === 'string' && value.startsWith('enc:')
      ? Buffer.from(value.slice(4), 'base64').toString('utf8')
      : value,
  isEncrypted: (value) => typeof value === 'string' && value.startsWith('enc:'),
  encryptDbPassword: (value) => (value ? `enc:${Buffer.from(String(value), 'utf8').toString('base64')}` : ''),
  decryptDbPassword: (value) =>
    typeof value === 'string' && value.startsWith('enc:')
      ? Buffer.from(value.slice(4), 'base64').toString('utf8')
      : value,
  getDecryptFailures: () => 0,
  resetDecryptFailures: () => {}
}))

import {
  getConfig,
  getPublicConfig,
  loadConfig,
  normalizeConfig,
  patchConfig,
  reloadConfig,
  saveConfig,
  setConfig
} from './config'
import { SECRET_MASK } from '../../../shared/secrets'
import { buildConfigExport } from '../../../shared/configTransfer'
import { CONFIG_VERSION } from './configMigrations'

function decode(value) {
  return typeof value === 'string' && value.startsWith('enc:')
    ? Buffer.from(value.slice(4), 'base64').toString('utf8')
    : value
}

function readDisk() {
  return JSON.parse(fs.readFileSync(state.configPath, 'utf8'))
}

async function seedConfig(overrides = {}) {
  await fs.promises.writeFile(
    state.configPath,
    JSON.stringify({
      theme: 'system',
      ai_api_keys: { openai: 'sk-legacy', bailian: '' },
      image_hosting: {
        active: 'github',
        providers: { github: { token: 'ghp_secret', repo: 'owner/repo' } }
      },
      ...overrides
    }),
    'utf8'
  )
}

let dir

beforeEach(async () => {
  dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'ntoolbox-config-'))
  state.installDir = dir
  state.configPath = path.join(dir, 'config.json')
  state.warn.mockClear()
  state.error.mockClear()
  setConfig({})
})

afterEach(async () => {
  await fs.promises.rm(dir, { recursive: true, force: true })
})

describe('config secret storage', () => {
  it('migrates legacy plaintext secrets and encrypts them on write-back', async () => {
    await seedConfig()
    await loadConfig()

    expect(getConfig().appearance.theme).toBe('system')
    expect(getConfig().ai.keys.openai).toBe('sk-legacy')
    expect(getConfig().image_hosting.providers.github.token).toBe('ghp_secret')
    expect(getPublicConfig().ai.keys.openai).toBe(SECRET_MASK)
    expect(getPublicConfig().image_hosting.providers.github.token).toBe(SECRET_MASK)

    await expect(saveConfig({ appearance: { theme: 'dark' } })).resolves.toBe(true)

    const disk = readDisk()
    expect(disk.config_version).toBe(CONFIG_VERSION)
    expect(disk.appearance.theme).toBe('dark')
    expect(disk.ai.keys.openai.startsWith('enc:')).toBe(true)
    expect(decode(disk.ai.keys.openai)).toBe('sk-legacy')
    expect(disk.ai.keys.bailian).toBe('')
    expect(disk.image_hosting.providers.github.token.startsWith('enc:')).toBe(true)
    expect(decode(disk.image_hosting.providers.github.token)).toBe('ghp_secret')
    expect(disk.image_hosting.providers.github.repo).toBe('owner/repo')
    expect(fs.existsSync(`${state.configPath}.bak`)).toBe(true)
  })

  it('restores masked input from stored values instead of persisting the mask', async () => {
    await seedConfig()
    await loadConfig()
    const publicConfig = getPublicConfig()

    await expect(
      saveConfig({
        ai: { keys: publicConfig.ai.keys, persona: '测试人设' },
        image_hosting: publicConfig.image_hosting
      })
    ).resolves.toBe(true)

    const disk = readDisk()
    expect(disk.ai.persona).toBe('测试人设')
    expect(decode(disk.ai.keys.openai)).toBe('sk-legacy')
    expect(decode(disk.image_hosting.providers.github.token)).toBe('ghp_secret')
    expect(getConfig().ai.keys.openai).toBe('sk-legacy')
    expect(getConfig().ai.persona).toBe('测试人设')
    expect(getConfig().image_hosting.providers.github.token).toBe('ghp_secret')
  })

  it('masks MCP connector env and headers and restores them on save', async () => {
    await seedConfig({
      config_version: 3,
      extensions: {
        mcp_servers: [
          {
            name: 'slack',
            type: 'stdio',
            command: 'npx',
            args: ['-y', 'pkg'],
            env: { SLACK_BOT_TOKEN: 'xoxb-secret' },
            enabled: true
          },
          {
            name: 'remote',
            type: 'http',
            url: 'https://mcp.example.com',
            headers: { Authorization: 'Bearer abc' },
            enabled: true
          }
        ]
      }
    })
    await loadConfig()

    const publicConfig = getPublicConfig()
    expect(publicConfig.extensions.mcp_servers[0].env.SLACK_BOT_TOKEN).toBe(SECRET_MASK)
    expect(publicConfig.extensions.mcp_servers[1].headers.Authorization).toBe(SECRET_MASK)
    expect(getConfig().extensions.mcp_servers[0].env.SLACK_BOT_TOKEN).toBe('xoxb-secret')

    await expect(saveConfig({ extensions: publicConfig.extensions })).resolves.toBe(true)

    const disk = readDisk()
    expect(decode(disk.extensions.mcp_servers[0].env.SLACK_BOT_TOKEN)).toBe('xoxb-secret')
    expect(decode(disk.extensions.mcp_servers[1].headers.Authorization)).toBe('Bearer abc')
    expect(getConfig().extensions.mcp_servers[0].env.SLACK_BOT_TOKEN).toBe('xoxb-secret')
    expect(getConfig().extensions.mcp_servers[1].headers.Authorization).toBe('Bearer abc')
  })

  it('preserves matching database and Redis passwords when restoring an exported config', async () => {
    await seedConfig({
      config_version: 3,
      database: {
        connections: [{ id: 'db-1', name: 'local', host: 'localhost', password: 'db-secret', savePassword: true }]
      },
      redis: {
        connections: [{ name: 'cache', host: '127.0.0.1', port: 6379, password: 'redis-secret', savePassword: true }]
      }
    })
    await loadConfig()

    const exported = buildConfigExport(getConfig()).config
    expect(exported.database.connections[0].password).toBe(SECRET_MASK)
    expect(exported.redis.connections[0].password).toBe(SECRET_MASK)
    await expect(saveConfig(exported)).resolves.toBe(true)

    expect(getConfig().database.connections[0].password).toBe('db-secret')
    expect(getConfig().redis.connections[0].password).toBe('redis-secret')
  })

  it('masks proxy credentials for the renderer and encrypts them at rest', async () => {
    const proxyUrl = 'http://proxy-user:proxy-secret@proxy.example.com:7890'
    await seedConfig({
      config_version: 3,
      network: { proxy: { mode: 'manual', url: proxyUrl, bypass: '<local>' } }
    })
    await loadConfig()

    expect(getConfig().network.proxy.url).toBe(proxyUrl)
    const publicUrl = getPublicConfig().network.proxy.url
    expect(publicUrl).toContain(SECRET_MASK)
    expect(publicUrl).not.toContain('proxy-secret')

    await expect(saveConfig({ network: getPublicConfig().network })).resolves.toBe(true)

    const disk = readDisk()
    expect(disk.network.proxy.url.startsWith('enc:')).toBe(true)
    expect(decode(disk.network.proxy.url)).toContain('proxy-secret')
    expect(getConfig().network.proxy.url).toContain('proxy-secret')
    expect(getPublicConfig().network.proxy.url).toContain(SECRET_MASK)
  })

  it('keeps plaintext values in memory after saving', async () => {
    await seedConfig()
    await loadConfig()
    await saveConfig({ appearance: { theme: 'dark' } })

    expect(getConfig().appearance.theme).toBe('dark')
    expect(getConfig().ai.keys.openai).toBe('sk-legacy')
    expect(getConfig().image_hosting.providers.github.token).toBe('ghp_secret')
  })
})

describe('config atomic writes', () => {
  it('serializes concurrent saves and merges each update', async () => {
    await seedConfig()
    await loadConfig()

    const results = await Promise.all([
      saveConfig({ appearance: { theme: 'dark' } }),
      saveConfig({ appearance: { font_size: 'large' } }),
      saveConfig({ ai: { persona: 'concurrent-save-test' } })
    ])
    expect(results).toEqual([true, true, true])

    const disk = readDisk()
    expect(disk.appearance.theme).toBe('dark')
    expect(disk.appearance.font_size).toBe('large')
    expect(disk.ai.persona).toBe('concurrent-save-test')
    const leftovers = (await fs.promises.readdir(dir)).filter((name) => name.endsWith('.tmp'))
    expect(leftovers).toEqual([])
    expect(JSON.parse(fs.readFileSync(`${state.configPath}.bak`, 'utf8')).ai.persona).toBe('concurrent-save-test')
  })

  it('patchConfig merges partial updates based on the latest config', async () => {
    await seedConfig()
    await loadConfig()

    const results = await Promise.all([
      patchConfig({ appearance: { theme: 'light' } }),
      patchConfig({ appearance: { font_size: 'small' } }),
      patchConfig({ notifications: { upload_done: false } })
    ])
    expect(results).toEqual([true, true, true])

    const disk = readDisk()
    expect(disk.appearance.theme).toBe('light')
    expect(disk.appearance.font_size).toBe('small')
    expect(disk.ai.keys.openai).toBeDefined()
    expect(getConfig().notifications.upload_done).toBe('off')
  })

  it('patchConfig applies only the base-relative delta so intervening external fields survive', async () => {
    await seedConfig()
    await loadConfig()
    const base = { update: { auto_update: true, check_interval: 1 } }
    const localPayload = { update: { auto_update: false, check_interval: 1 } }

    await patchConfig({ update: { check_interval: 6 } })
    await expect(patchConfig(localPayload, base)).resolves.toBe(true)

    expect(getConfig().update.auto_update).toBe(false)
    expect(getConfig().update.check_interval).toBe(6)
  })

  it('patchConfig merges array element edits into the latest config without dropping external additions', async () => {
    await seedConfig()
    await loadConfig()
    await patchConfig({ ai: { fallback: { models: ['bailian:qwen'] } } })

    const results = await Promise.all([
      patchConfig({ ai: { fallback: { models: ['bailian:qwen', 'external:two'] } } }),
      patchConfig(
        { ai: { fallback: { models: ['bailian:qwen', 'local:one'] } } },
        { ai: { fallback: { models: ['bailian:qwen'] } } }
      )
    ])
    expect(results).toEqual([true, true])

    expect(getConfig().ai.fallback.models).toEqual(['bailian:qwen', 'local:one', 'external:two'])
  })

  it('patchConfig merges custom provider arrays by id without dropping external additions', async () => {
    await seedConfig()
    await loadConfig()
    await patchConfig({
      ai: {
        custom_providers: [
          { id: 'custom_external', name: 'External' },
          { id: 'custom_a', name: 'A' }
        ]
      }
    })

    await expect(
      patchConfig(
        {
          ai: {
            custom_providers: [
              { id: 'custom_a', name: 'A-local' },
              { id: 'custom_b', name: 'B' }
            ]
          }
        },
        { ai: { custom_providers: [{ id: 'custom_a', name: 'A' }] } }
      )
    ).resolves.toBe(true)

    expect(getConfig().ai.custom_providers).toEqual([
      { id: 'custom_a', name: 'A-local' },
      { id: 'custom_b', name: 'B' },
      { id: 'custom_external', name: 'External' }
    ])
  })

  it('patchConfig rejects non-object payloads without writing', async () => {
    await seedConfig()
    await loadConfig()

    await expect(patchConfig(null)).resolves.toBe(false)
    await expect(patchConfig(['theme'])).resolves.toBe(false)
    await expect(patchConfig('dark')).resolves.toBe(false)
    expect(readDisk().appearance.theme).toBe('system')
  })

  it('recovers from a corrupt config.json by reading the backup', async () => {
    await fs.promises.writeFile(state.configPath, '{broken', 'utf8')
    await fs.promises.writeFile(
      `${state.configPath}.bak`,
      JSON.stringify({ config_version: 2, appearance: { theme: 'dark', font_size: 'large' } }),
      'utf8'
    )

    const loaded = await loadConfig()
    expect(loaded.appearance.theme).toBe('dark')
    expect(loaded.appearance.font_size).toBe('large')
    expect(state.warn).toHaveBeenCalled()
  })
})

describe('config migration on load', () => {
  it('maps v1 keys to the current config version and writes it back', async () => {
    await seedConfig({
      base_path: '/tmp/scripts',
      developer_ch_name: '李四',
      ai_provider: 'deepseek',
      ai_persona: '运维专家',
      ai_agent_max_iterations: 10,
      ai_tool_policy: 'high-risk',
      database_safe_mode: false,
      database_page_size: 200,
      dbConnections: [{ id: 'c1', name: 'prod' }],
      dbConnectionGroups: ['生产', '生产'],
      dbTransferTasks: [{ id: 't1' }],
      db_backup_tasks: [{ id: 'b1', name: 'backup', cron: '0 1 * * *' }],
      memory_auto_capture: false,
      market_sources: { clawhub: 'https://mirror.example.com' }
    })

    const loaded = await loadConfig()
    expect(loaded.config_version).toBe(CONFIG_VERSION)
    expect(loaded.sql_generator.base_path).toBe('/tmp/scripts')
    expect(loaded.sql_generator.developer.ch_name).toBe('李四')
    expect(loaded.ai.provider).toBe('deepseek')
    expect(loaded.ai.persona).toBe('运维专家')
    expect(loaded.ai.agent.max_iterations).toBe(20)
    expect(loaded.ai.agent.tool_policy).toBe('high-risk')
    expect(loaded.database.safe_mode).toBe(false)
    expect(loaded.database.page_size).toBe(200)
    expect(loaded.database.connections).toHaveLength(1)
    expect(loaded.database.connection_groups).toEqual(['生产'])
    expect(loaded.database.transfer_tasks).toEqual([{ id: 't1' }])
    expect(loaded.database.backup_tasks).toHaveLength(1)
    expect(loaded.memory.auto_capture).toBe(false)
    expect(loaded.network.market_sources.clawhub).toBe('https://mirror.example.com')

    const disk = readDisk()
    expect(disk.config_version).toBe(CONFIG_VERSION)
    expect(disk.sql_generator.base_path).toBe('/tmp/scripts')
    expect(disk.ai.agent.max_iterations).toBe(20)
    expect(disk).not.toHaveProperty('ai_api_keys')
    expect(disk).not.toHaveProperty('base_path')
    expect(disk.app).not.toHaveProperty('base_path')
  })

  it('absorbs legacy bailian_api_key once into ai.keys', async () => {
    await seedConfig({ bailian_api_key: 'sk-bailian-legacy' })
    const loaded = await loadConfig()
    expect(loaded.ai.keys.bailian).toBe('sk-bailian-legacy')
    expect(decode(readDisk().ai.keys.bailian)).toBe('sk-bailian-legacy')
  })

  it('migrates v2 config to v3 and writes it back', async () => {
    const v2 = {
      config_version: 2,
      app: { base_path: '/tmp/scripts', developer: { ch_name: '王五', en_name: 'wangwu' }, text_edit_app: 'subl' },
      appearance: { theme: 'dark' }
    }
    await fs.promises.writeFile(state.configPath, JSON.stringify(v2), 'utf8')

    const loaded = await loadConfig()
    expect(loaded.appearance.theme).toBe('dark')
    expect(loaded.sql_generator.base_path).toBe('/tmp/scripts')
    expect(loaded.sql_generator.developer.ch_name).toBe('王五')
    expect(loaded.sql_generator.text_edit_app).toBe('subl')

    const disk = readDisk()
    expect(disk.config_version).toBe(CONFIG_VERSION)
    expect(disk.app).not.toHaveProperty('base_path')
  })

  it('keeps current-version config untouched and does not rewrite the file', async () => {
    const current = { config_version: CONFIG_VERSION, appearance: { theme: 'dark' } }
    await fs.promises.writeFile(state.configPath, JSON.stringify(current), 'utf8')
    const before = fs.statSync(state.configPath).mtimeMs

    const loaded = await loadConfig()
    expect(loaded.appearance.theme).toBe('dark')
    expect(fs.statSync(state.configPath).mtimeMs).toBe(before)
  })
})

describe('onboarding and pinned tools', () => {
  it('treats profiles created before the onboarding flag as already onboarded', async () => {
    await seedConfig({ first_launch_done: true })
    const loaded = await loadConfig()
    expect(loaded.app.onboarding_done).toBe(true)
  })

  it('keeps onboarding pending for a fresh profile', async () => {
    await seedConfig({ first_launch_done: false })
    const loaded = await loadConfig()
    expect(loaded.app.onboarding_done).toBe(false)
  })

  it('persists deduplicated pinned tools', async () => {
    await seedConfig()
    await loadConfig()
    await expect(patchConfig({ app: { pinned_tools: ['/cron', '/cron', '/json-parser'] } })).resolves.toBe(true)
    expect(getConfig().app.pinned_tools).toEqual(['/cron', '/json-parser'])
    expect(readDisk().app.pinned_tools).toEqual(['/cron', '/json-parser'])
  })
})

describe('chat-only preference', () => {
  it('defaults to false and keeps an explicit true', () => {
    expect(normalizeConfig({}).ai.agent.chat_only).toBe(false)
    expect(normalizeConfig({ ai: { agent: { chat_only: true } } }).ai.agent.chat_only).toBe(true)
  })

  it('persists the chat-only flag', async () => {
    await seedConfig()
    await loadConfig()

    await expect(patchConfig({ ai: { agent: { chat_only: true } } })).resolves.toBe(true)
    expect(getConfig().ai.agent.chat_only).toBe(true)
    expect(readDisk().ai.agent.chat_only).toBe(true)

    await expect(patchConfig({ ai: { agent: { chat_only: false } } })).resolves.toBe(true)
    expect(getConfig().ai.agent.chat_only).toBe(false)
  })
})

describe('update skip version', () => {
  it('defaults to an empty skipped version', () => {
    expect(normalizeConfig({}).update.skip_version).toBe('')
  })

  it('normalizes the skipped version and drops invalid values', () => {
    expect(normalizeConfig({ update: { skip_version: 'v1.2.3' } }).update.skip_version).toBe('1.2.3')
    expect(normalizeConfig({ update: { skip_version: '../x' } }).update.skip_version).toBe('')
  })

  it('persists and clears the skipped version', async () => {
    await seedConfig()
    await loadConfig()

    await expect(patchConfig({ update: { skip_version: 'v2.0.0' } })).resolves.toBe(true)
    expect(getConfig().update.skip_version).toBe('2.0.0')
    expect(readDisk().update.skip_version).toBe('2.0.0')

    await expect(patchConfig({ update: { skip_version: '' } })).resolves.toBe(true)
    expect(readDisk().update.skip_version).toBe('')
  })
})

describe('unknown keys and reload queue', () => {
  it('preserves unknown top-level keys during normalization and reload', async () => {
    const normalized = normalizeConfig({ appearance: { theme: 'dark' }, plugin_extension: { enabled: true } })
    expect(normalized.plugin_extension).toEqual({ enabled: true })
    expect(normalized.appearance.theme).toBe('dark')

    await seedConfig({ config_version: CONFIG_VERSION, plugin_extension: { enabled: true } })
    await loadConfig()
    expect(getConfig().plugin_extension).toEqual({ enabled: true })
  })

  it('reloads config from disk through the serialized save queue', async () => {
    await seedConfig({ config_version: CONFIG_VERSION, appearance: { theme: 'light' } })
    await loadConfig()
    expect(getConfig().appearance.theme).toBe('light')

    await seedConfig({ config_version: CONFIG_VERSION, appearance: { theme: 'dark' } })
    const reloaded = await reloadConfig()
    expect(reloaded.success).not.toBe(false)
    expect(getConfig().appearance.theme).toBe('dark')
  })
})
