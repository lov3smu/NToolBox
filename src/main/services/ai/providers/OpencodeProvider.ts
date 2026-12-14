import BaseProvider from './BaseProvider'
import { getThinkingStyle } from '../thinking'
import { ZEN_CATALOG } from '../catalogs/zen'

class OpencodeProvider extends BaseProvider {
  [key: string]: any
  constructor({ apiKey, timeout, connectionTimeout, maxRetries, retryBaseDelay }: any = {}) {
    super({
      name: 'OpenCode',
      apiKey,
      hostname: 'opencode.ai',
      path: '/inference/openai/v1/chat/completions',
      modelsPath: '/inference/openai/v1/models',
      validateModel: 'glm-5.3-flash',
      validateWithChat: true,
      models: ZEN_CATALOG.models,
      defaultModel: ZEN_CATALOG.defaultModel,
      thinkingStyle: (model) => getThinkingStyle('opencode', model),
      timeout,
      streamUsage: true,
      connectionTimeout,
      maxRetries,
      retryBaseDelay
    })
  }
}

export default OpencodeProvider
