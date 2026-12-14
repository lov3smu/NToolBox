import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import { useChatProviders } from './useChatProviders'

const ipc = vi.hoisted(() => ({
  getAiProviders: vi.fn(),
  patchConfig: vi.fn()
}))

vi.mock('@/ipc', () => ipc)
vi.mock('@/i18n', () => ({ t: (key) => key }))

const localProvider = {
  type: 'ollama',
  name: 'Ollama',
  custom: false,
  hasApiKey: true,
  defaultModel: 'llama3.2',
  models: [
    { id: 'llama3.2', name: 'Llama 3.2', thinking: false },
    { id: 'qwen2.5', name: 'Qwen 2.5', thinking: false }
  ]
}

const providerCatalog = [
  {
    type: 'bailian',
    name: '百炼',
    custom: false,
    hasApiKey: true,
    defaultModel: 'qwen-max',
    models: [
      { id: 'qwen-max', name: 'Qwen Max', thinking: false },
      { id: 'qwen-plus', name: 'Qwen Plus', thinking: false }
    ]
  },
  {
    type: 'openai',
    name: 'OpenAI',
    custom: false,
    hasApiKey: true,
    defaultModel: 'gpt-4o',
    models: [{ id: 'gpt-4o', name: 'GPT-4o', thinking: false }]
  }
]

function createConfig(agent: any = {}) {
  return {
    ai: {
      provider: 'bailian',
      keys: { bailian: 'sk-bailian', openai: 'sk-openai' },
      models: {
        bailian: {
          default: 'qwen-max',
          models: [
            { id: 'qwen-max', name: 'Qwen Max' },
            { id: 'qwen-plus', name: 'Qwen Plus' }
          ]
        },
        openai: { default: 'gpt-4o', models: [{ id: 'gpt-4o', name: 'GPT-4o' }] }
      },
      usage: { show: true },
      context: { compress_threshold: 70, keep_recent: 6 },
      agent: { tool_policy: 'all', ...agent }
    }
  }
}

async function flush() {
  await Promise.resolve()
  await Promise.resolve()
  await nextTick()
}

let scope: ReturnType<typeof effectScope> | null = null

beforeEach(() => {
  ipc.getAiProviders.mockResolvedValue(providerCatalog)
  ipc.patchConfig.mockResolvedValue(true)
})

afterEach(() => {
  scope?.stop()
  scope = null
  vi.clearAllMocks()
})

function createProviders(config: any, session: any = { id: 's1', provider: 'bailian', model: 'qwen-max' }) {
  const showError = vi.fn()
  const persistCurrentSession = vi.fn()
  scope = effectScope()
  const result = scope.run(() =>
    useChatProviders({
      config,
      getCurrentSession: () => session,
      persistCurrentSession,
      showError
    })
  )
  if (!result) throw new Error('failed to create provider scope')
  return { api: result, session, showError, persistCurrentSession }
}

describe('useChatProviders', () => {
  it('persists the chosen model as the default and in the active conversation', async () => {
    const config = ref(createConfig())
    const { api, session, persistCurrentSession } = createProviders(config)

    await api.loadProviders()
    expect(api.selectedModel.value).toBe('qwen-max')

    api.chooseModel('openai', 'gpt-4o')

    expect(api.selectedProvider.value).toBe('openai')
    expect(api.selectedModel.value).toBe('gpt-4o')
    expect(session).toMatchObject({ provider: 'openai', model: 'gpt-4o' })
    expect(persistCurrentSession).toHaveBeenCalledWith(session)
    await flush()
    expect(ipc.patchConfig).toHaveBeenCalledWith({
      ai: { provider: 'openai', models: { openai: { default: 'gpt-4o' } } }
    })
  })

  it('keeps the previous provider catalog when a refresh fails or returns empty', async () => {
    const config = ref(createConfig())
    const { api } = createProviders(config)
    await api.loadProviders()
    expect(api.providers.value).toHaveLength(2)
    expect(api.selectedModel.value).toBe('qwen-max')

    ipc.getAiProviders.mockResolvedValueOnce([])
    await api.loadProviders()
    expect(api.providers.value).toHaveLength(2)
    expect(api.selectedProvider.value).toBe('bailian')
    expect(api.selectedModel.value).toBe('qwen-max')

    ipc.getAiProviders.mockRejectedValueOnce(new Error('network'))
    await api.loadProviders()
    expect(api.providers.value).toHaveLength(2)
    expect(api.selectedModel.value).toBe('qwen-max')
  })

  it('ignores stale concurrent provider catalog responses', async () => {
    const config = ref(createConfig())
    const { api } = createProviders(config)
    let resolveSlow
    ipc.getAiProviders.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveSlow = resolve
        })
    )
    const slow = api.loadProviders()
    await api.loadProviders()
    expect(api.providers.value).toHaveLength(2)

    ipc.getAiProviders.mockClear()
    resolveSlow([
      {
        type: 'custom',
        name: 'Stale',
        custom: true,
        hasApiKey: true,
        defaultModel: 'stale-model',
        models: [{ id: 'stale-model', name: 'Stale', thinking: false }]
      }
    ])
    await slow
    expect(api.providers.value.map((provider) => provider.type)).toEqual(['bailian', 'openai'])
    expect(api.selectedProvider.value).toBe('bailian')
  })

  it('persists approval modes and restores config changes without writing them back', async () => {
    const config = ref(createConfig())
    const { api } = createProviders(config)

    expect(api.approvalMode.value).toBe('all')
    api.approvalMode.value = 'auto'
    await flush()
    expect(ipc.patchConfig).toHaveBeenLastCalledWith({ ai: { agent: { tool_policy: 'auto' } } })

    ipc.patchConfig.mockClear()
    config.value = createConfig({ tool_policy: 'high-risk', chat_only: false })
    await flush()
    expect(api.approvalMode.value).toBe('high-risk')
    expect(ipc.patchConfig).not.toHaveBeenCalled()

    api.approvalMode.value = 'chat'
    await flush()
    expect(ipc.patchConfig).toHaveBeenLastCalledWith({ ai: { agent: { chat_only: true } } })

    ipc.patchConfig.mockClear()
    config.value = createConfig({ tool_policy: 'high-risk', chat_only: true })
    await flush()
    expect(api.approvalMode.value).toBe('chat')
    expect(ipc.patchConfig).not.toHaveBeenCalled()

    api.approvalMode.value = 'auto'
    await flush()
    expect(ipc.patchConfig).toHaveBeenLastCalledWith({
      ai: { agent: { chat_only: false, tool_policy: 'auto' } }
    })
  })

  it('restores chat-only mode from saved config', async () => {
    const config = ref(createConfig({ tool_policy: 'auto', chat_only: true }))
    const { api } = createProviders(config)

    expect(api.approvalMode.value).toBe('chat')
    await flush()
    expect(ipc.patchConfig).not.toHaveBeenCalled()
  })

  it('reports a failed preference save', async () => {
    ipc.patchConfig.mockResolvedValue(false)
    const config = ref(createConfig())
    const { api, showError } = createProviders(config)

    api.approvalMode.value = 'auto'
    await flush()

    expect(showError).toHaveBeenCalledWith('保存失败，请检查配置')
  })

  it('enables pure local mode by selecting a local provider and model in one click', async () => {
    ipc.getAiProviders.mockResolvedValue([...providerCatalog, localProvider])
    const config = ref(createConfig())
    const { api, session, persistCurrentSession, showError } = createProviders(config)

    await api.loadProviders()
    expect(api.selectedProvider.value).toBe('bailian')
    expect(api.localModeBadge.value.label).toBe('开启纯本地')

    await api.toggleLocalPureMode()

    expect(ipc.patchConfig).toHaveBeenCalledWith({
      ai: {
        provider: 'ollama',
        local: { pure_mode: true },
        models: { ollama: { default: 'llama3.2' } }
      }
    })
    expect(api.selectedProvider.value).toBe('ollama')
    expect(api.selectedModel.value).toBe('llama3.2')
    expect(session).toMatchObject({ provider: 'ollama', model: 'llama3.2' })
    expect(persistCurrentSession).toHaveBeenCalledWith(session)
    expect(showError).not.toHaveBeenCalled()
  })

  it('turns pure local mode off without changing the selected provider', async () => {
    const raw = createConfig()
    raw.ai.local = { pure_mode: true }
    const config = ref(raw)
    ipc.getAiProviders.mockResolvedValue([...providerCatalog, localProvider])
    const { api, showError } = createProviders(config, { id: 's1', provider: 'ollama', model: 'llama3.2' })

    await api.loadProviders()
    expect(api.selectedProvider.value).toBe('ollama')
    expect(api.localModeBadge.value.label).toBe('纯本地模式')
    expect(api.localModeHint.value).toMatchObject({ active: true, tone: 'local' })

    await api.toggleLocalPureMode()

    expect(ipc.patchConfig).toHaveBeenCalledWith({ ai: { local: { pure_mode: false } } })
    expect(api.selectedProvider.value).toBe('ollama')
    expect(showError).not.toHaveBeenCalled()
  })

  it('warns when pure local mode is on with a cloud provider', async () => {
    const raw = createConfig()
    raw.ai.local = { pure_mode: true }
    const config = ref(raw)
    const { api } = createProviders(config)

    await api.loadProviders()

    expect(api.selectedProvider.value).toBe('bailian')
    expect(api.localModeHint.value).toMatchObject({
      active: true,
      tone: 'warning',
      actionLabel: '切换本地模型'
    })
    expect(api.localModeHint.value.text).toContain('Ollama')
  })

  it('explains how to configure a local model when none is available', async () => {
    ipc.getAiProviders.mockResolvedValue(providerCatalog)
    const config = ref(createConfig())
    const { api, showError, session } = createProviders(config)

    await api.loadProviders()
    await api.toggleLocalPureMode()

    expect(ipc.patchConfig).not.toHaveBeenCalled()
    expect(showError).toHaveBeenCalledWith('未检测到可用的本地模型，请先启动并配置 Ollama 或 LM Studio')
    expect(api.selectedProvider.value).toBe('bailian')
    expect(session).toMatchObject({ provider: 'bailian', model: 'qwen-max' })
  })

  it('rolls back provider selection when enabling pure local mode fails to save', async () => {
    ipc.getAiProviders.mockResolvedValue([...providerCatalog, localProvider])
    ipc.patchConfig.mockResolvedValue(false)
    const config = ref(createConfig())
    const { api, showError, session } = createProviders(config)

    await api.loadProviders()
    await api.toggleLocalPureMode()

    expect(api.selectedProvider.value).toBe('bailian')
    expect(api.selectedModel.value).toBe('qwen-max')
    expect(session).toMatchObject({ provider: 'bailian', model: 'qwen-max' })
    expect(showError).toHaveBeenCalledWith('保存失败，请检查配置')
  })
})
