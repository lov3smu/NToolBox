import BaseProvider from './BaseProvider'
import { getThinkingStyle } from '../thinking'

class BailianProvider extends BaseProvider {
  [key: string]: any
  constructor({ apiKey, timeout, connectionTimeout, maxRetries, retryBaseDelay }: any = {}) {
    super({
      name: '百炼',
      apiKey,
      hostname: 'dashscope.aliyuncs.com',
      path: '/compatible-mode/v1/chat/completions',
      modelsPath: '/compatible-mode/v1/models',
      validateModel: 'qwen3.8-flash',
      models: [
        { id: 'qwen3.8-max', name: 'qwen3.8-max', contextWindow: 1000000, inputTypes: ['text', 'image'] },
        { id: 'qwen3.7-plus', name: 'qwen3.7-plus', contextWindow: 1000000, inputTypes: ['text', 'image'] },
        { id: 'qwen3.8-flash', name: 'qwen3.8-flash', contextWindow: 1000000, inputTypes: ['text', 'image'] }
      ],
      defaultModel: 'qwen3.8-max',
      thinkingStyle: getThinkingStyle('bailian'),
      streamUsage: true,
      timeout,
      connectionTimeout,
      maxRetries,
      retryBaseDelay
    })
  }
}

export default BailianProvider
