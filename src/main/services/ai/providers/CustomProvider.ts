import BaseProvider from './BaseProvider'
import { getThinkingStyle } from '../thinking'

// 自定义 OpenAI 兼容服务商：地址、密钥、模型目录全部来自配置
class CustomProvider extends BaseProvider {
  [key: string]: any
  constructor({
    apiKey,
    timeout,
    connectionTimeout,
    maxRetries,
    retryBaseDelay,
    name,
    models,
    defaultModel
  }: any = {}) {
    super({
      name: name || '自定义服务商',
      apiKey,
      hostname: '',
      path: '/v1/chat/completions',
      modelsPath: '/v1/models',
      models: Array.isArray(models) ? models : [],
      defaultModel: defaultModel || '',
      thinkingStyle: (model) => getThinkingStyle('custom', model),
      timeout,
      connectionTimeout,
      maxRetries,
      retryBaseDelay
    })
  }
}

export default CustomProvider
