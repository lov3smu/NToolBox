import { computed, ref } from 'vue'
import { useToast } from '@/composables'
import { copyToClipboard, getItemInfo, openFolder, readTextDocument } from '@/ipc'
import { copyToClipboard as copyTextToClipboard } from '@/utils/clipboard'
import { t } from '@/i18n'
import { sendKindForPath } from '@shared/sendTo'

// 右键菜单、文件操作（打开/复制路径/属性）与“发送到…”菜单
export function useExplorerActions({ openPath }) {
  const { showSuccess, showError } = useToast()

  const contextMenu = ref({
    show: false,
    x: 0,
    y: 0,
    item: null
  })

  const properties = ref({
    show: false,
    info: null,
    x: 0,
    y: 0
  })

  const sendMenu = ref({ show: false, x: 0, y: 0 })
  const sendResource = ref(null)
  const canSendContextItem = computed(() => {
    const item = contextMenu.value.item
    return Boolean(item && !item.isDirectory && sendKindForPath(item.path))
  })

  function showContextMenu(event, item) {
    contextMenu.value = {
      show: true,
      x: event.clientX,
      y: event.clientY,
      item
    }
  }

  function hideContextMenu() {
    contextMenu.value.show = false
  }

  async function sendContextItem() {
    const item = contextMenu.value.item
    if (!item) return
    const kind = sendKindForPath(item.path)
    if (!kind) return

    const anchor = { x: contextMenu.value.x, y: contextMenu.value.y }
    hideContextMenu()

    if (kind === 'image') {
      sendResource.value = { kind: 'image', title: item.name, path: item.path }
      sendMenu.value = { show: true, ...anchor }
      return
    }

    const result = await readTextDocument(item.path)
    if (!result?.success) {
      showError(result?.error || t('读取文件失败'))
      return
    }
    sendResource.value = { kind: 'text', title: item.name, text: result.content }
    sendMenu.value = { show: true, ...anchor }
  }

  function onSendDone(target) {
    showSuccess(t('已发送到 {name}', { name: t(target.name) }))
  }

  async function openItem() {
    const item = contextMenu.value.item
    if (!item) return
    hideContextMenu()

    if (item.isDirectory) {
      const success = await openFolder(item.path)
      if (!success) showError(t('打开失败'))
      return
    }
    await openPath(item)
  }

  function parentDirectoryPath(targetPath) {
    const trimmed = String(targetPath || '').replace(/[\\/]+$/, '')
    const index = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'))
    if (index < 0) return ''
    if (index === 0) return trimmed.slice(0, 1)
    if (index === 2 && /^[A-Za-z]:[\\/]/.test(trimmed)) return trimmed.slice(0, 3)
    return trimmed.slice(0, index)
  }

  async function openContainingDirectory() {
    const item = contextMenu.value.item
    if (!item || item.isDirectory) return
    const parentPath = parentDirectoryPath(item.path)
    if (!parentPath) return
    hideContextMenu()

    const success = await openFolder(parentPath)
    if (!success) showError(t('打开失败'))
  }

  async function copyFilePath() {
    const item = contextMenu.value.item
    if (!item) return

    const success = await copyToClipboard(item.path)
    if (success) {
      showSuccess(t('已复制文件路径'))
    }
    hideContextMenu()
  }

  async function copyDirectoryName() {
    const item = contextMenu.value.item
    if (!item) return

    const success = await copyTextToClipboard(item.path)
    if (success) {
      showSuccess(t('已复制目录路径'))
    }
    hideContextMenu()
  }

  async function copyDirectoryFiles() {
    const item = contextMenu.value.item
    if (!item) return

    const success = await copyToClipboard(item.path, false)
    if (success) {
      showSuccess(t('已复制所有文件路径'))
    }
    hideContextMenu()
  }

  async function copyAllFilesPath() {
    const item = contextMenu.value.item
    if (!item) return

    const success = await copyToClipboard(item.path, true)
    if (success) {
      showSuccess(t('已复制所有文件路径（含子目录）'))
    }
    hideContextMenu()
  }

  async function showProperties() {
    const item = contextMenu.value.item
    const x = contextMenu.value.x
    const y = contextMenu.value.y
    if (!item) return
    hideContextMenu()

    const result = await getItemInfo(item.path)
    if (result.success) {
      properties.value = {
        show: true,
        info: result.info,
        x,
        y
      }
    } else {
      showError(result.error || t('获取信息失败'))
    }
  }

  function closeProperties() {
    properties.value.show = false
  }

  return {
    contextMenu,
    properties,
    sendMenu,
    sendResource,
    canSendContextItem,
    showContextMenu,
    hideContextMenu,
    sendContextItem,
    onSendDone,
    openItem,
    parentDirectoryPath,
    openContainingDirectory,
    copyFilePath,
    copyDirectoryName,
    copyDirectoryFiles,
    copyAllFilesPath,
    showProperties,
    closeProperties
  }
}
