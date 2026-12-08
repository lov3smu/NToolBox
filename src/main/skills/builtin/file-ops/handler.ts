import { t } from '../../../services/i18n.js'
import { listAction, statAction } from './list.js'
import { mapAction } from './map.js'
import { displayPath, resolveBasePath, resolveTarget } from './paths.js'
import { readAction, readBatch } from './read.js'
import { searchAction } from './search.js'
import { copyAction, deleteAction, moveAction } from './transfer.js'
import { editAction, mkdirAction, writeAction } from './write.js'

export default async function handler(params, context) {
  const { log } = context
  const {
    action,
    path: inputPath = '.',
    limit = 100,
    max_bytes: maxBytes = 204800,
    offset: lineOffset = 0,
    max_lines: maxLines = 0
  } = params

  log.debug(`执行 file-ops: action=${action}`)

  if (typeof context.isPathWithinBase !== 'function') {
    return { success: false, error: t('文件路径校验不可用，已拒绝执行') }
  }

  const base = resolveBasePath(context)
  if (base.error) return { success: false, error: base.error }

  if (action === 'read' && Array.isArray(params.paths)) {
    return readBatch(params.paths, base.basePath, context.isPathWithinBase, maxBytes)
  }

  const targetResult = resolveTarget(inputPath, base.basePath, context.isPathWithinBase)
  if (targetResult.error) return { success: false, error: targetResult.error }

  const { target } = targetResult
  const relativePath = displayPath(base.basePath, target)

  try {
    switch (action) {
      case 'list':
        return await listAction({ action, target, relativePath, limit })

      case 'read':
        return await readAction({ action, target, relativePath, maxBytes, lineOffset, maxLines })

      case 'edit':
        return await editAction({ action, params, context, target, relativePath })

      case 'write':
      case 'append':
        return await writeAction({ action, params, context, target, relativePath })

      case 'mkdir':
        return await mkdirAction({ action, context, target, relativePath })

      case 'copy':
        return await copyAction({ action, params, context, base, target, relativePath })

      case 'move':
        return await moveAction({ action, params, context, base, target, relativePath })

      case 'delete':
        return await deleteAction({ action, params, context, base, target, relativePath })

      case 'search':
        return await searchAction({ action, params, target, relativePath, limit })

      case 'map':
        return await mapAction({ action, context })

      case 'stat':
        return await statAction({ action, target, relativePath })

      default:
        return { success: false, error: `未知的操作类型：${action}` }
    }
  } catch (error) {
    log.debug(`file-ops ${action} 失败`)
    return { success: false, error: error.message }
  }
}
