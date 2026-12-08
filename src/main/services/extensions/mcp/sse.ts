// @ts-nocheck — TODO(types): 主进程历史动态边界，迁移期暂缓类型检查
import { t } from '../../i18n'
import { MAX_BUFFER_SIZE } from './constants'

// 解析 SSE 事件流：data 行以换行拼接，空行分隔事件
function createSseParser(onEvent) {
  let buffer = ''
  return (chunk) => {
    buffer += chunk
    if (buffer.length > MAX_BUFFER_SIZE) {
      buffer = ''
      return
    }
    let index = buffer.indexOf('\n\n')
    while (index >= 0) {
      const block = buffer.slice(0, index)
      buffer = buffer.slice(index + 2)
      let event = 'message'
      const data: any[] = []
      for (const line of block.split('\n')) {
        if (!line || line.startsWith(':')) continue
        const colon = line.indexOf(':')
        const field = colon < 0 ? line : line.slice(0, colon)
        const value = colon < 0 ? '' : line.slice(colon + 1).replace(/^ /, '')
        if (field === 'event') event = value || 'message'
        else if (field === 'data') data.push(value)
      }
      if (data.length) onEvent({ event, data: data.join('\n') })
      index = buffer.indexOf('\n\n')
    }
  }
}

export async function readEventStream(response, onEvent, { signal, shouldStop } = {}) {
  const reader = response.body?.getReader()
  if (!reader) throw new Error(t('MCP 服务未返回事件流'))
  const decoder = new TextDecoder()
  const feed = createSseParser(onEvent)
  try {
    while (!signal?.aborted) {
      const { done, value } = await reader.read()
      if (done) return
      feed(decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n'))
      if (shouldStop?.()) return
    }
  } finally {
    try {
      await reader.cancel()
    } catch {
      // 流已结束
    }
  }
}
