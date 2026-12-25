import BaseProvider from './BaseProvider'
import { getThinkingStyle } from '../thinking'

class ZhipuProvider extends BaseProvider {
  [key: string]: any
  constructor({ apiKey, timeout, connectionTimeout, maxRetries, retryBaseDelay }: any = {}) {
    super({
      name: '智谱AI',
      apiKey,
      hostname: 'open.bigmodel.cn',
      path: '/api/paas/v4/chat/completions',
      modelsPath: '/api/paas/v4/models',
      validateModel: 'glm-4.7-flash',
      models: [
        { id: 'glm-5.3', name: 'glm-5.3', contextWindow: 1000000, inputTypes: ['text'] },
        { id: 'glm-5.2', name: 'glm-5.2', contextWindow: 1000000, inputTypes: ['text'] },
        { id: 'glm-5', name: 'glm-5', contextWindow: 204800, inputTypes: ['text'] },
        { id: 'glm-4.7', name: 'glm-4.7', contextWindow: 204800, inputTypes: ['text'] },
        { id: 'glm-4.7-flash', name: 'glm-4.7-flash', contextWindow: 204800, inputTypes: ['text'] }
      ],
      defaultModel: 'glm-5.3',
      thinkingStyle: getThinkingStyle('zhipu'),
      timeout,
      streamUsage: true,
      connectionTimeout,
      maxRetries,
      retryBaseDelay
    })
  }
}

export default ZhipuProvider
