import { ref } from 'vue'
import { useToast } from '@/composables'
import { t } from '@/i18n'

// 「发送到」菜单：资源描述、弹出位置与发送完成提示（发送目标由 SendToMenu 组件提供）
export function useClipboardSend() {
  const { showSuccess } = useToast()

  const sendMenu = ref({ show: false, x: 0, y: 0 })
  const sendResource = ref(null)

  function entryResource(entry) {
    if (!entry) return null
    if (entry.type === 'image') {
      if (typeof entry.imagePath === 'string' && entry.imagePath) {
        return { kind: 'image', title: t('剪贴板图片'), path: entry.imagePath }
      }
      if (typeof entry.image !== 'string' || !entry.image.startsWith('data:image/')) return null
      return { kind: 'image', title: t('剪贴板图片'), dataUrl: entry.image }
    }
    if (entry.type !== 'text') return null
    return { kind: 'text', title: t('剪贴板文本'), text: entry.text }
  }

  function snippetResource(snippet) {
    return { kind: 'text', title: snippet.name, text: snippet.text }
  }

  function openSendMenu(event, resource) {
    if (!resource) return
    sendResource.value = resource
    const rect = event.currentTarget.getBoundingClientRect()
    sendMenu.value = { show: true, x: rect.right - 252, y: rect.bottom + 6 }
  }

  function onSendDone(target) {
    showSuccess(t('已发送到 {name}', { name: t(target.name) }))
  }

  return { sendMenu, sendResource, entryResource, snippetResource, openSendMenu, onSendDone }
}
