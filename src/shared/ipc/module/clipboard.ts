import type { IpcDomainContract } from '../core.js'

export const domain: IpcDomainContract = {
  channels: {
    clipboardHistory: 'clipboard-history',
    clipboardReadText: 'clipboard-read-text',
    clipboardWriteSensitive: 'clipboard-write-sensitive',
    clipboardCopy: 'clipboard-copy',
    clipboardRemove: 'clipboard-remove',
    clipboardTogglePin: 'clipboard-toggle-pin',
    clipboardClear: 'clipboard-clear',
    clipboardSetPaused: 'clipboard-set-paused'
  },
  methods: [
    ['clipboardHistory', { entries: [], paused: false }],
    ['clipboardReadText', { success: false, text: '' }],
    ['clipboardWriteSensitive', false],
    ['clipboardCopy', false],
    ['clipboardRemove', false],
    ['clipboardTogglePin', false],
    ['clipboardClear', false],
    ['clipboardSetPaused', false]
  ],
  events: {
    clipboardChanged: 'clipboard-changed'
  },
  listeners: [['onClipboardChanged', 'clipboardChanged']]
}
