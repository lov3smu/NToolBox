import { API_UNAVAILABLE } from '../core.js'
import type { IpcDomainContract } from '../core.js'

export const domain: IpcDomainContract = {
  channels: {
    inlineAi: 'inline-ai',
    cancelInlineAi: 'cancel-inline-ai',
    validateApiKey: 'validate-api-key',
    aiTestModel: 'ai-test-model',
    aiSystemPrompt: 'ai-system-prompt',
    getAiApiKey: 'get-ai-api-key',
    getAiProviders: 'get-ai-providers',
    getAiBudgetStatus: 'get-ai-budget-status',
    getAiCostReport: 'get-ai-cost-report',
    getProviderModels: 'get-provider-models'
  },
  methods: [
    ['inlineAi', API_UNAVAILABLE],
    ['cancelInlineAi', false],
    ['validateApiKey', { valid: false, status: 0, error: '当前环境不可用' }],
    ['aiTestModel', { valid: false, status: 0, error: '当前环境不可用' }],
    ['aiSystemPrompt', { success: false, prompt: '', error: 'API not available' }],
    ['getAiApiKey', ''],
    ['getAiProviders', []],
    ['getAiBudgetStatus', { month: '', spentUSD: 0, limitUSD: 0, ratio: 0, level: 0 }],
    [
      'getAiCostReport',
      {
        success: false,
        range: 'all',
        total: { sessions: 0, costUSD: 0, promptTokens: 0, completionTokens: 0, totalTokens: 0, calls: 0 },
        sessions: [],
        workspaces: [],
        truncated: false,
        budget: null,
        error: 'API not available'
      }
    ],
    ['getProviderModels', { success: false, models: [], defaultModel: '', error: 'API not available' }]
  ]
}
