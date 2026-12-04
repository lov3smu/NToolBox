import {
  getClipboardState,
  copyClipboardEntry,
  removeClipboardEntry,
  toggleClipboardPin,
  clearClipboardHistory,
  readClipboardText,
  writeSensitiveClipboardText,
  setClipboardPaused
} from '../../services/clipboard.js'
import { recordActivityEvent } from '../../services/activityEvents.js'
import { t } from '../../services/i18n.js'
import { IPC_CHANNELS } from '../../../shared/ipc'

export function registerClipboardHandlers(handle) {
  handle(IPC_CHANNELS.clipboardHistory, async () => getClipboardState())

  handle(IPC_CHANNELS.clipboardReadText, async () => readClipboardText())

  handle(IPC_CHANNELS.clipboardWriteSensitive, async (_event, text) => {
    if (typeof text !== 'string' || !text || text.length > 1024 * 1024) return false
    const written = writeSensitiveClipboardText(text)
    if (written) {
      // 审计只记录"发生了一次敏感复制"，不记录内容
      void recordActivityEvent({
        kind: 'clipboard',
        title: t('敏感内容已复制到剪贴板'),
        body: '',
        route: '/clipboard',
        status: 'success'
      })
    }
    return written
  })

  handle(IPC_CHANNELS.clipboardCopy, async (_event, id) => {
    if (typeof id !== 'string') return false
    return copyClipboardEntry(id)
  })

  handle(IPC_CHANNELS.clipboardRemove, async (_event, id) => {
    if (typeof id !== 'string') return false
    return removeClipboardEntry(id)
  })

  handle(IPC_CHANNELS.clipboardTogglePin, async (_event, id) => {
    if (typeof id !== 'string') return false
    return toggleClipboardPin(id)
  })

  handle(IPC_CHANNELS.clipboardClear, async () => clearClipboardHistory())

  handle(IPC_CHANNELS.clipboardSetPaused, async (_event, value) => setClipboardPaused(value === true))
}
