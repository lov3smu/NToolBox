// @ts-nocheck — TODO(types): 主进程历史动态边界，迁移期暂缓类型检查
import BaseProvider from './BaseProvider'
import { getThinkingStyle } from '../thinking'

class DeepSeekProvider extends BaseProvider {
  [key: string]: any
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
