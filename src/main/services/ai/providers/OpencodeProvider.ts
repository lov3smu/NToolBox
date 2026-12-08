// @ts-nocheck — TODO(types): 主进程历史动态边界，迁移期暂缓类型检查
import BaseProvider from './BaseProvider'
import { ZEN_CATALOG } from '../catalogs/zen'

class OpencodeProvider extends BaseProvider {
  [key: string]: any
  constructor({ apiKey, timeout, connectionTimeout } = {}) {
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
      timeout,
      connectionTimeout
    })
  }
}

export default OpencodeProvider
