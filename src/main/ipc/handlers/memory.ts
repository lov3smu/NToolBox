import { dialog } from 'electron'
import { t } from '../../services/i18n'
import {
  KNOWLEDGE_FILE_EXTENSIONS,
  addKnowledgeSource,
  addMemory,
  clearMemory,
  clearProjectMemory,
  getMemoryOverview,
  removeKnowledgeSource,
  removeMemory,
  searchKnowledge,
  setKnowledgeSourceEnabled,
  updateMemory
} from '../../services/agent/memory'
import { IPC_CHANNELS } from '../../../shared/ipc'
import { getDialogParentWindow } from './common'

export function registerMemoryHandlers(handle) {
  handle(IPC_CHANNELS.memorySelectFiles, async () => {
    const result: any = await dialog.showOpenDialog(getDialogParentWindow(), {
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: t('文本与文档'), extensions: [...KNOWLEDGE_FILE_EXTENSIONS] },
        { name: t('所有文件'), extensions: ['*'] }
      ]
    })
    return { canceled: result.canceled, paths: result.filePaths || [] }
  })

  handle(IPC_CHANNELS.memoryOverview, async (_event, workspacePath) => {
    return await getMemoryOverview(workspacePath)
  })

  handle(IPC_CHANNELS.memoryAdd, async (_event, input) => {
    return await addMemory(input)
  })

  handle(IPC_CHANNELS.memoryUpdate, async (_event, input) => {
    return await updateMemory(input)
  })

  handle(IPC_CHANNELS.memoryRemove, async (_event, input) => {
    return await removeMemory(input)
  })

  handle(IPC_CHANNELS.memoryClear, async (_event, input) => {
    return await clearMemory(input)
  })

  handle(IPC_CHANNELS.memoryClearProject, async (_event, workspacePath) => {
    return await clearProjectMemory(workspacePath)
  })

  handle(IPC_CHANNELS.memoryKnowledgeAdd, async (_event, input) => {
    return await addKnowledgeSource(input)
  })

  handle(IPC_CHANNELS.memoryKnowledgeRemove, async (_event, id) => {
    return await removeKnowledgeSource(id)
  })

  handle(IPC_CHANNELS.memoryKnowledgeToggle, async (_event, id, enabled) => {
    return await setKnowledgeSourceEnabled(id, enabled)
  })

  handle(IPC_CHANNELS.memoryKnowledgeSearch, async (_event, input) => {
    return await searchKnowledge(input)
  })
}
