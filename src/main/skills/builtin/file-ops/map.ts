import { describeFileMap } from '../../../services/agent/fileMap.js'
import { formatSize } from './common.js'

export async function mapAction({ action, context }) {
  const view = describeFileMap(context.fileMap)
  if (view.total === 0) {
    return {
      success: true,
      content: '本次会话尚未读取任何文件。先用 action=read 读取，之后可用 action=map 查看已读文件清单。',
      metadata: { action, total: 0, returned: 0, truncated: false }
    }
  }

  const lines = view.entries.map((entry) => {
    const size = entry.size === null ? '大小未知' : formatSize(entry.size)
    const lineText = entry.lines === null ? '行数未知' : `${entry.lines} 行`
    return `- ${entry.path}（${size}，${lineText}${entry.truncated ? '，仅读了部分' : ''}）`
  })
  let content = `本次会话已读文件（${view.total} 个，本次列出 ${lines.length} 个）：\n${lines.join('\n')}`
  if (view.truncated) content += `\n... 还有 ${view.total - lines.length} 个未列出`

  return {
    success: true,
    content,
    metadata: {
      action,
      total: view.total,
      returned: lines.length,
      truncated: view.truncated,
      entries: view.entries
    }
  }
}
