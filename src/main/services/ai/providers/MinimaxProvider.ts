import BaseProvider from './BaseProvider'
import { getThinkingStyle } from '../thinking'

class MinimaxProvider extends BaseProvider {
  [key: string]: any
  constructor({ apiKey, groupId, timeout, connectionTimeout, maxRetries, retryBaseDelay }: any = {}) {
    super({
      name: 'MiniMax',
      apiKey,
      hostname: 'api.minimax.cn',
      path: '/v1/chat/completions',
      modelsPath: '/v1/models',
      validateModel: 'MiniMax-M3',
      models: [
        { id: 'MiniMax-M3.1-Flash', name: 'MiniMax-M3.1-Flash', contextWindow: 1000000, inputTypes: ['text', 'image'] },
        { id: 'MiniMax-M3', name: 'MiniMax-M3', contextWindow: 1000000, inputTypes: ['text', 'image'] }
      ],
      defaultModel: 'MiniMax-M3',
      thinkingStyle: getThinkingStyle('minimax'),
      timeout,
      streamUsage: true,
      connectionTimeout,
      maxRetries,
      retryBaseDelay
    })
    this.groupId = groupId
  }
}

export default MinimaxProvider
