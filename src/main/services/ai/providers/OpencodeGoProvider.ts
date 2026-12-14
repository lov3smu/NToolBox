import { randomUUID } from 'crypto'
import BaseProvider from './BaseProvider'
import { getThinkingStyle } from '../thinking'
import { GO_CATALOG } from '../catalogs/go'

class OpencodeGoProvider extends BaseProvider {
  [key: string]: any
  constructor({ apiKey, timeout, connectionTimeout, maxRetries, retryBaseDelay }: any = {}) {
    super({
      name: 'OpenCode Go',
      apiKey,
      hostname: 'opencode.ai',
      path: '/inference/go/openai/v1/chat/completions',
      modelsPath: '/inference/go/openai/v1/models',
      validateModel: 'glm-5.3-flash',
      validateWithChat: true,
      models: GO_CATALOG.models,
      defaultModel: GO_CATALOG.defaultModel,
      thinkingStyle: (model) => getThinkingStyle('opencode_go', model),
      timeout,
      streamUsage: true,
      connectionTimeout,
      maxRetries,
      retryBaseDelay
    })
    // Go 网关要求携带稳定的会话 ID，缺失时所有请求都会 400 MissingSessionID
    this.sessionId = `ses_${randomUUID().replace(/-/g, '')}`
  }

  getHeaders(extra: any = {}, apiKey = this.apiKey, options: any = {}) {
    const conversationId = typeof options?.conversationId === 'string' ? options.conversationId.trim() : ''
    const sessionId = conversationId ? `ses_${conversationId.replace(/-/g, '')}` : this.sessionId
    return super.getHeaders({ 'x-opencode-session': sessionId, ...extra }, apiKey)
  }
}

export default OpencodeGoProvider
