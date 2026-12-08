import { computed, onUnmounted, ref } from 'vue'
import { useToast } from '@/composables'
import { t } from '@/i18n'
import { copyToClipboard } from '@/utils/clipboard'
import { openExternal } from '@/api'
import { IMAGE_HOST_LINK_FORMATS, formatImageLink } from '@shared/imageHosts'

// 链接格式切换与复制反馈（格式目录来自 shared/imageHosts.js，不在此处复制）
export function useImageLinkCopy({ settings, persistSettings }) {
  const { showError, showInfo } = useToast()
  const linkFormats = IMAGE_HOST_LINK_FORMATS

  const copiedId = ref('')
  let copiedTimer = null

  const linkFormatLabel = computed(
    () => linkFormats.find((format) => format.value === settings.value.linkFormat)?.label || 'URL'
  )

  async function setLinkFormat(format) {
    if (format === settings.value.linkFormat) return
    settings.value.linkFormat = format
    const label = linkFormats.find((item) => item.value === format)?.label || format
    await persistSettings({ successMessage: t('复制格式已切换为 {format}', { format: label }) })
  }

  function markCopied(id) {
    copiedId.value = id
    if (copiedTimer) clearTimeout(copiedTimer)
    copiedTimer = setTimeout(() => {
      copiedId.value = ''
      copiedTimer = null
    }, 1200)
  }

  async function copyText(text, id, label = linkFormatLabel.value) {
    if (!text) return
    const success = await copyToClipboard(text)
    if (!success) {
      showError(t('复制失败'))
      return
    }
    markCopied(id)
    showInfo(t('已复制 {label}', { label }))
  }

  function copyTask(task) {
    if (!task.url) return
    copyText(formatImageLink(task.url, settings.value.linkFormat, task.name), task.id)
  }

  function copyRecord(record) {
    copyText(formatImageLink(record.url, settings.value.linkFormat, record.name), record.id)
  }

  function openRecord(record) {
    if (record.url) openExternal(record.url)
  }

  onUnmounted(() => {
    if (copiedTimer) clearTimeout(copiedTimer)
  })

  return {
    linkFormats,
    copiedId,
    linkFormatLabel,
    setLinkFormat,
    markCopied,
    copyText,
    copyTask,
    copyRecord,
    openRecord
  }
}
