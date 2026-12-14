import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createProviderState } from './providerState'
import { createModelPersistence } from './modelPersistence'

const ipc = vi.hoisted(() => ({
  aiSystemPrompt: vi.fn(),
  aiTestModel: vi.fn(),
  configLastError: vi.fn(),
  getAiApiKey: vi.fn(),
  getAiProviders: vi.fn(),
  getLastIpcError: vi.fn(),
  getProviderModels: vi.fn(),
  openExternal: vi.fn(),
  patchConfig: vi.fn(),
  reloadConfig: vi.fn(),
  validateApiKey: vi.fn()
}))

vi.mock('@/ipc', () => ipc)
vi.mock('@/i18n', () => ({
  t: (key: string, params?: Record<string, any>) => key.replace(/\{(\w+)\}/g, (_, name) => String(params?.[name] ?? ''))
}))

function createCustomProviderState(modelPersistence = createModelPersistence()) {
  const showError = vi.fn()
  const showSuccess = vi.fn()
  const state = createProviderState({ showError, showSuccess, modelPersistence })
  const type = state.addCustomProvider()
  const provider = state.aiProviders.value.find((item) => item.type === type)
  if (!type || !provider) throw new Error('custom provider was not created')

  provider.name = '测试服务商'
  state.aiApiKeys.value = { ...state.aiApiKeys.value, [type]: 'sk-draft' }
  state.aiBaseUrls.value = { ...state.aiBaseUrls.value, [type]: 'https://example.test/v1' }
  state.modelConfigs.value = {
    ...state.modelConfigs.value,
    [type]: {
      default: 'model-1',
      models: [{ id: 'model-1', name: 'Model 1', inputTypes: ['text'] }]
    }
  }
  return { state, type, provider, showError, showSuccess }
}

function markCustomProviderSaved(ctx: ReturnType<typeof createCustomProviderState>) {
  const { state, type } = ctx
  const savedModels = {
    default: 'model-1',
    models: [{ id: 'model-1', name: 'Model 1', inputTypes: ['text'] }]
  }
  state.aiApiKeys.value = { ...state.aiApiKeys.value, [type]: 'sk-saved' }
  state.savedApiKeys.value = { ...state.savedApiKeys.value, [type]: 'sk-saved' }
  state.aiBaseUrls.value = { ...state.aiBaseUrls.value, [type]: 'https://saved.test/v1' }
  state.savedBaseUrls.value = { ...state.savedBaseUrls.value, [type]: 'https://saved.test/v1' }
  state.savedCustomProviders.value = [{ id: type, name: '测试服务商' }]
  state.aiModels.value = { ...state.aiModels.value, [type]: savedModels }
  state.initialModelConfigs.value = { ...state.initialModelConfigs.value, [type]: savedModels }
  const pending = { ...state.pendingProviders.value }
  delete pending[type]
  state.pendingProviders.value = pending
  state.aiProvider.value = type
  state.fallbackModels.value = [`${type}:model-1`, 'bailian:qwen-max']
}

describe('createProviderState persistence', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    ipc.patchConfig.mockResolvedValue(true)
    ipc.reloadConfig.mockResolvedValue(undefined)
    ipc.getAiProviders.mockResolvedValue([])
    ipc.configLastError.mockResolvedValue('')
    ipc.getLastIpcError.mockReturnValue('')
  })

  it('writes a custom provider card, reloads config, and refreshes its model config', async () => {
    const ctx = createCustomProviderState()
    await ctx.state.saveProviderCard(ctx.provider)

    expect(ipc.patchConfig).toHaveBeenCalledTimes(1)
    const patch = ipc.patchConfig.mock.calls[0][0]
    const base = ipc.patchConfig.mock.calls[0][1]
    expect(patch.ai.provider).toBe(ctx.type)
    expect(patch.ai.keys[ctx.type]).toBe('sk-draft')
    expect(patch.ai.base_urls[ctx.type]).toBe('https://example.test/v1')
    expect(patch.ai.models[ctx.type]).toEqual({
      default: 'model-1',
      models: [{ id: 'model-1', name: 'Model 1', inputTypes: ['text'] }]
    })
    expect(patch.ai.custom_providers).toEqual([{ id: ctx.type, name: '测试服务商' }])
    expect(base.ai.provider).toBe(ctx.type)
    expect(base.ai.keys).toEqual({})
    expect(base.ai.models).toEqual({})
    expect(base.ai.custom_providers).toEqual([])

    expect(ipc.reloadConfig).toHaveBeenCalledTimes(1)
    expect(ipc.getAiProviders).toHaveBeenCalledTimes(1)
    expect(ctx.showSuccess).toHaveBeenCalledWith('测试服务商 配置已保存')
    expect(ctx.showError).not.toHaveBeenCalled()
    expect(ctx.state.savedApiKeys.value[ctx.type]).toBe('sk-draft')
    expect(ctx.state.savedBaseUrls.value[ctx.type]).toBe('https://example.test/v1')
    expect(ctx.state.savedCustomProviders.value).toEqual([{ id: ctx.type, name: '测试服务商' }])
    expect(ctx.state.aiModels.value[ctx.type]).toEqual({
      default: 'model-1',
      models: [{ id: 'model-1', name: 'Model 1', inputTypes: ['text'] }]
    })
    expect(ctx.state.pendingProviders.value[ctx.type]).toBeUndefined()
    expect(ctx.state.modelConfigSources.value[ctx.type]).toBe('config')
  })

  it.each([
    [
      'missing custom name',
      (ctx: ReturnType<typeof createCustomProviderState>) => {
        ctx.provider.name = '   '
      },
      '请填写自定义服务商的名称'
    ],
    [
      'missing base URL',
      (ctx: ReturnType<typeof createCustomProviderState>) => {
        ctx.state.aiBaseUrls.value = { ...ctx.state.aiBaseUrls.value, [ctx.type]: '' }
      },
      '请填写自定义服务商的 API 地址'
    ],
    [
      'invalid base URL',
      (ctx: ReturnType<typeof createCustomProviderState>) => {
        ctx.state.aiBaseUrls.value = { ...ctx.state.aiBaseUrls.value, [ctx.type]: 'ftp://example.test' }
      },
      '测试服务商 的 API 地址必须是有效的 http(s) URL'
    ],
    [
      'empty model list',
      (ctx: ReturnType<typeof createCustomProviderState>) => {
        ctx.state.modelConfigs.value = { ...ctx.state.modelConfigs.value, [ctx.type]: { default: '', models: [] } }
      },
      '请至少保留一个模型'
    ],
    [
      'duplicate model IDs',
      (ctx: ReturnType<typeof createCustomProviderState>) => {
        ctx.state.modelConfigs.value = {
          ...ctx.state.modelConfigs.value,
          [ctx.type]: {
            default: 'model-1',
            models: [
              { id: 'model-1', name: 'Model 1' },
              { id: 'model-1', name: 'Model 1 copy' }
            ]
          }
        }
      },
      '模型 ID "model-1" 重复'
    ]
  ])('rejects a custom provider card with %s without writing', async (_, configure, message) => {
    const ctx = createCustomProviderState()
    configure(ctx)
    await ctx.state.saveProviderCard(ctx.provider)

    expect(ipc.patchConfig).not.toHaveBeenCalled()
    expect(ipc.reloadConfig).not.toHaveBeenCalled()
    expect(ctx.showError).toHaveBeenCalledWith(message)
  })

  it('restores saved credentials and model config without writing when a card is cancelled', () => {
    const ctx = createCustomProviderState()
    markCustomProviderSaved(ctx)
    ctx.state.aiApiKeys.value = { ...ctx.state.aiApiKeys.value, [ctx.type]: 'sk-unsaved' }
    ctx.state.aiBaseUrls.value = { ...ctx.state.aiBaseUrls.value, [ctx.type]: 'https://unsaved.test/v1' }
    ctx.state.modelConfigs.value = {
      ...ctx.state.modelConfigs.value,
      [ctx.type]: { default: 'model-2', models: [{ id: 'model-2', name: 'Model 2' }] }
    }
    ctx.state.modelConfigSources.value = { ...ctx.state.modelConfigSources.value, [ctx.type]: 'builtin' }

    ctx.state.cancelProviderCard(ctx.provider)

    expect(ipc.patchConfig).not.toHaveBeenCalled()
    expect(ctx.state.aiApiKeys.value[ctx.type]).toBe('sk-saved')
    expect(ctx.state.aiBaseUrls.value[ctx.type]).toBe('https://saved.test/v1')
    expect(ctx.state.modelConfigs.value[ctx.type]).toEqual({
      default: 'model-1',
      models: [{ id: 'model-1', name: 'Model 1', inputTypes: ['text'] }]
    })
    expect(ctx.state.modelConfigSources.value[ctx.type]).toBe('config')
    expect(ctx.showError).not.toHaveBeenCalled()
  })

  it('clears a saved custom provider, drops its fallback models, and reloads the provider list', async () => {
    const ctx = createCustomProviderState()
    markCustomProviderSaved(ctx)
    ctx.state.removeProviderTarget.value = ctx.type

    await ctx.state.confirmRemoveProvider()

    expect(ipc.patchConfig).toHaveBeenCalledTimes(1)
    const patch = ipc.patchConfig.mock.calls[0][0]
    const base = ipc.patchConfig.mock.calls[0][1]
    expect(patch.ai.provider).toBe('')
    expect(patch.ai.keys[ctx.type]).toBe('')
    expect(patch.ai.base_urls[ctx.type]).toBe('')
    expect(patch.ai.models[ctx.type]).toEqual({ default: '', models: [] })
    expect(patch.ai.custom_providers).toEqual([])
    expect(patch.ai.fallback.models).toEqual(['bailian:qwen-max'])
    expect(base.ai.provider).toBe(ctx.type)
    expect(base.ai.keys[ctx.type]).toBe('sk-saved')
    expect(base.ai.base_urls[ctx.type]).toBe('https://saved.test/v1')
    expect(base.ai.models[ctx.type]).toEqual({
      default: 'model-1',
      models: [{ id: 'model-1', name: 'Model 1', inputTypes: ['text'] }]
    })
    expect(base.ai.fallback.models).toEqual([`${ctx.type}:model-1`, 'bailian:qwen-max'])
    expect(base.ai.custom_providers).toEqual([{ id: ctx.type, name: '测试服务商' }])
    expect(ipc.reloadConfig).toHaveBeenCalledTimes(1)
    expect(ipc.getAiProviders).toHaveBeenCalledTimes(1)
    expect(ctx.showSuccess).toHaveBeenCalledTimes(1)
    expect(ctx.showError).not.toHaveBeenCalled()
    expect(ctx.state.removeProviderTarget.value).toBe('')
    expect(ctx.state.savedApiKeys.value[ctx.type]).toBe('')
    expect(ctx.state.savedBaseUrls.value[ctx.type]).toBe('')
    expect(ctx.state.savedCustomProviders.value).toEqual([])
    expect(ctx.state.aiModels.value[ctx.type]).toEqual({ default: '', models: [] })
    expect(ctx.state.aiProvider.value).toBe('')
    expect(ctx.state.fallbackModels.value).toEqual(['bailian:qwen-max'])
  })

  it('reports the config failure and keeps the card pending when its explicit patch fails', async () => {
    const ctx = createCustomProviderState()
    ipc.patchConfig.mockResolvedValue(false)
    ipc.configLastError.mockResolvedValue('disk full')

    await ctx.state.saveProviderCard(ctx.provider)

    expect(ipc.patchConfig).toHaveBeenCalledTimes(1)
    expect(ipc.reloadConfig).not.toHaveBeenCalled()
    expect(ipc.getAiProviders).not.toHaveBeenCalled()
    expect(ctx.showSuccess).not.toHaveBeenCalled()
    expect(ctx.showError).toHaveBeenCalledWith('保存失败: disk full')
    expect(ctx.state.savedApiKeys.value[ctx.type]).toBeUndefined()
    expect(ctx.state.pendingProviders.value[ctx.type]).toBe(true)
  })

  it('uses the saved model-kind provider as the provider baseline for card writes', async () => {
    const modelPersistence = createModelPersistence()
    modelPersistence.bind({
      flush: vi.fn(async () => true),
      enqueue: vi.fn(async (task: () => Promise<any>) => task()),
      getSavedModelState: () => ({ ai: { provider: 'bailian' } })
    })
    const ctx = createCustomProviderState(modelPersistence)

    await ctx.state.saveProviderCard(ctx.provider)

    const patch = ipc.patchConfig.mock.calls[0][0]
    const base = ipc.patchConfig.mock.calls[0][1]
    expect(patch.ai.provider).toBe(ctx.type)
    expect(base.ai.provider).toBe('bailian')
  })
})
