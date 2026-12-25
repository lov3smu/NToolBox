import BaseProvider from './BaseProvider'
import { t } from '../../i18n'
import { extractLocalToolCallsFromContent, normalizeLocalToolCalls } from './localToolAdapter'

// 本地服务走 OpenAI 兼容接口，无需 API Key，也不参与内置模型目录
class LocalProvider extends BaseProvider {
  [key: string]: any
  constructor(config: any) {
    super({
      requiresApiKey: false,
      protocol: 'http:',
      models: [],
      defaultModel: '',
      validateModel: '',
      ...config
    })
  }

  validateConfig() {
    return { valid: true }
  }

  parseResponse(responseData, tools = undefined) {
    return super.parseResponse(responseData, tools)
  }

  finalizeStreamedToolCalls(stream, validToolCalls, tools = undefined) {
    if (Array.isArray(tools) && tools.length === 0) {
      return { toolCalls: validToolCalls || [], content: stream.content || '' }
    }
    const embedded = extractLocalToolCallsFromContent(stream.content || '', validToolCalls || [], tools)
    return {
      toolCalls: normalizeLocalToolCalls(embedded.toolCalls),
      content: embedded.embeddedCount > 0 ? embedded.content : stream.content || ''
    }
  }

  endpoint() {
    return this.baseUrl || `${this.protocol}//${this.hostname}:${this.port}`
  }

  async validateApiKey() {
    const result = await super.validateApiKey()
    if (result.valid || result.status !== 0) return result
    return { ...result, error: t('无法连接本地服务（{p0}），请确认服务已启动', { p0: this.endpoint() }) }
  }

  async listRemoteModels(apiKey = this.apiKey) {
    const result = await super.listRemoteModels(apiKey)
    if (!result.success && /CONNECTION_REFUSED|ECONNREFUSED|ENOTFOUND|ETIMEDOUT/i.test(result.error || '')) {
      return { ...result, error: t('无法连接本地服务（{p0}），请确认服务已启动', { p0: this.endpoint() }) }
    }
    return result
  }
}

class OllamaProvider extends LocalProvider {
  [key: string]: any
  constructor({ apiKey, timeout, connectionTimeout, maxRetries, retryBaseDelay }: any = {}) {
    super({
      name: 'Ollama',
      apiKey,
      hostname: '127.0.0.1',
      port: 11434,
      path: '/v1/chat/completions',
      modelsPath: '/v1/models',
      timeout,
      connectionTimeout,
      maxRetries,
      retryBaseDelay
    })
  }
}

class LmStudioProvider extends LocalProvider {
  [key: string]: any
  constructor({ apiKey, timeout, connectionTimeout, maxRetries, retryBaseDelay }: any = {}) {
    super({
      name: 'LM Studio',
      apiKey,
      hostname: '127.0.0.1',
      port: 1234,
      path: '/v1/chat/completions',
      modelsPath: '/v1/models',
      timeout,
      connectionTimeout,
      maxRetries,
      retryBaseDelay
    })
  }
}

export { OllamaProvider, LmStudioProvider }
