// @ts-nocheck — TODO(types): 主进程历史动态边界，迁移期暂缓类型检查
import BaseProvider from './BaseProvider'

// 自定义 OpenAI 兼容服务商：地址、密钥、模型目录全部来自配置
class CustomProvider extends BaseProvider {
  [key: string]: any
  constructor({ apiKey, timeout, connectionTimeout, name, models, defaultModel } = {}) {
    super({
      name: name || '自定义服务商',
      apiKey,
      hostname: '',
      path: '/v1/chat/completions',
      modelsPath: '/v1/models',
      models: Array.isArray(models) ? models : [],
      defaultModel: defaultModel || '',
      timeout,
      connectionTimeout
    })
  }
}

export default CustomProvider
