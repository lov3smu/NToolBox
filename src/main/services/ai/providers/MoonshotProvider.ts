import BaseProvider from './BaseProvider'
import { getThinkingStyle } from '../thinking'

class MoonshotProvider extends BaseProvider {
  [key: string]: any
  constructor({ apiKey, timeout, connectionTimeout, maxRetries, retryBaseDelay }: any = {}) {
    super({
      name: 'Kimi',
      apiKey,
      hostname: 'api.moonshot.cn',
      path: '/v1/chat/completions',
      modelsPath: '/v1/models',
      validateModel: 'kimi-k3',
      models: [
        { id: 'kimi-k3.1-pro', name: 'kimi-k3.1-pro', contextWindow: 1000000, inputTypes: ['text', 'image'] },
        {
          id: 'kimi-k3.1-pro-highspeed',
          name: 'kimi-k3.1-pro-highspeed',
          contextWindow: 1000000,
          inputTypes: ['text', 'image']
        },
        { id: 'kimi-k3', name: 'kimi-k3', contextWindow: 1000000, inputTypes: ['text', 'image'] }
      ],
      defaultModel: 'kimi-k3.1-pro',
      thinkingStyle: getThinkingStyle('moonshot'),
      temperatureFixed: true,
      timeout,
      streamUsage: true,
      connectionTimeout,
      maxRetries,
      retryBaseDelay
    })
  }
}

export default MoonshotProvider
