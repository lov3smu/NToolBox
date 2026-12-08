import { getProviderModels } from '@/api'
import { t } from '@/i18n'

export function createProviderModelFetch(deps) {
  const {
    aiApiKeys,
    aiBaseUrls,
    clearExpandedModels,
    defaultContextWindow,
    modelConfigSources,
    modelConfigs,
    modelFetchMessage,
    modelFetchSuccess,
    modelFetching,
    normalizeModelList
  } = deps

  function setModelFetchState(type, state) {
    if (state.fetching !== undefined) {
      modelFetching.value = { ...modelFetching.value, [type]: Boolean(state.fetching) }
    }
    if (state.success !== undefined) {
      modelFetchSuccess.value = { ...modelFetchSuccess.value, [type]: state.success }
    }
    if (state.message !== undefined) {
      modelFetchMessage.value = { ...modelFetchMessage.value, [type]: state.message }
    }
  }

  function mergeRemoteModels(remoteModels, previousModels) {
    return normalizeModelList(
      remoteModels.map((model) => {
        const existing = previousModels.find((item) => item.id === model.id)
        if (!existing) return model
        return {
          ...model,
          name: existing.name || model.name,
          contextWindow: existing.contextWindow,
          maxOutput: existing.maxOutput,
          inputTypes: existing.inputTypes,
          inputPrice: existing.inputPrice,
          outputPrice: existing.outputPrice
        }
      })
    )
  }

  async function refreshModels(provider) {
    const type = provider.type
    const apiKey = (aiApiKeys.value[type] || '').trim()
    if (!apiKey && !provider.hasEnvKey && provider.requiresApiKey !== false) {
      setModelFetchState(type, { success: false, message: t('请先填写 API Key 或设置环境变量，再获取最新模型') })
      return
    }

    setModelFetchState(type, { fetching: true, message: '' })

    try {
      const result = await getProviderModels(type, {
        apiKey,
        baseUrl: (aiBaseUrls.value[type] || '').trim(),
        refresh: true
      })
      if (Array.isArray(result)) {
        setModelFetchState(type, {
          fetching: false,
          success: false,
          message: t('主进程仍在运行旧版本，请重启应用后再获取最新模型')
        })
        return
      }
      if (!result?.success) {
        setModelFetchState(type, {
          fetching: false,
          success: false,
          message:
            result?.error || t('{name} 模型获取失败，请检查 API Key、网络或服务商接口状态', { name: t(provider.name) })
        })
        return
      }

      const config = modelConfigs.value[type]
      const models = mergeRemoteModels(result.models, config.models)
      if (models.length === 0) {
        setModelFetchState(type, { fetching: false, success: false, message: t('未获取到可用模型') })
        return
      }

      const keepDefault = models.some((model) => model.id === config.default)
      config.models = models
      config.default = keepDefault ? config.default : result.defaultModel || models[0].id
      modelConfigSources.value = { ...modelConfigSources.value, [type]: 'custom' }
      clearExpandedModels(type)
      setModelFetchState(type, {
        fetching: false,
        success: true,
        message: t('已获取 {count} 个可用模型', { count: models.length })
      })
    } catch (e) {
      setModelFetchState(type, {
        fetching: false,
        success: false,
        message: t('获取 {name} 模型失败: {error}', { name: t(provider.name), error: e.message })
      })
    }
  }

  async function resetModels(provider) {
    const type = provider.type
    setModelFetchState(type, { fetching: true, message: '' })

    try {
      const result = await getProviderModels(type, { defaults: true })
      if (!result?.success) {
        setModelFetchState(type, {
          fetching: false,
          success: false,
          message: result?.error || t('恢复内置模型失败')
        })
        return
      }

      const fallbackWindow = defaultContextWindow(provider)
      const models = normalizeModelList(
        result.models.map((model) => ({
          ...model,
          contextWindow: model.contextWindow || fallbackWindow
        }))
      )
      modelConfigs.value[type] = {
        default: result.defaultModel || models[0]?.id || '',
        models
      }
      modelConfigSources.value = { ...modelConfigSources.value, [type]: 'builtin' }
      clearExpandedModels(type)
      setModelFetchState(type, { fetching: false, success: true, message: t('已恢复内置模型列表') })
    } catch (e) {
      setModelFetchState(type, {
        fetching: false,
        success: false,
        message: t('恢复内置模型失败: {error}', { error: e.message })
      })
    }
  }

  return {
    mergeRemoteModels,
    refreshModels,
    resetModels,
    setModelFetchState
  }
}
