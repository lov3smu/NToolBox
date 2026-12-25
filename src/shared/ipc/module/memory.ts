import { API_UNAVAILABLE } from '../core.js'
import type { IpcDomainContract } from '../core.js'

export const domain: IpcDomainContract = {
  channels: {
    memoryOverview: 'memory-overview',
    memoryAdd: 'memory-add',
    memoryUpdate: 'memory-update',
    memoryRemove: 'memory-remove',
    memoryClear: 'memory-clear',
    memoryClearProject: 'memory-clear-project',
    memoryKnowledgeAdd: 'memory-knowledge-add',
    memoryKnowledgeRemove: 'memory-knowledge-remove',
    memoryKnowledgeToggle: 'memory-knowledge-toggle',
    memoryKnowledgeSearch: 'memory-knowledge-search',
    memorySelectFiles: 'memory-select-files'
  },
  methods: [
    ['memoryOverview', API_UNAVAILABLE],
    ['memoryAdd', API_UNAVAILABLE],
    ['memoryUpdate', API_UNAVAILABLE],
    ['memoryRemove', API_UNAVAILABLE],
    ['memoryClear', API_UNAVAILABLE],
    ['memoryClearProject', API_UNAVAILABLE],
    ['memoryKnowledgeAdd', API_UNAVAILABLE],
    ['memoryKnowledgeRemove', API_UNAVAILABLE],
    ['memoryKnowledgeToggle', API_UNAVAILABLE],
    ['memoryKnowledgeSearch', API_UNAVAILABLE],
    ['memorySelectFiles', { canceled: true, paths: [] }]
  ]
}
