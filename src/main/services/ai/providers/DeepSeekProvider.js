import BaseProvider from './BaseProvider.js'
import { getThinkingStyle } from '../thinking.js'

class DeepSeekProvider extends BaseProvider {
  constructor({ apiKey, timeout, connectionTimeout } = {}) {
    super({
      name: 'DeepSeek',
      apiKey,
      hostname: 'api.deepseek.com',
      path: '/v1/chat/completions',
      modelsPath: '/models',
      validateModel: 'deepseek-flash',
      models: [
        { id: 'deepseek-v4-pro', name: 'deepseek-v4-pro', contextWindow: 1000000, inputTypes: ['text'] },
        { id: 'deepseek-flash', name: 'deepseek-flash', contextWindow: 1000000, inputTypes: ['text'] }
      ],
      defaultModel: 'deepseek-v4-pro',
      thinkingStyle: getThinkingStyle('deepseek'),
      timeout,
      connectionTimeout
    })
  }
}

export default DeepSeekProvider
