import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { useSendReceiver, useToast } from '@/composables'
import { t } from '@/i18n'
import { imageHostSelectFiles, imageHostUpload, imageHostUploadClipboard, imageHostUploadData } from '@/api'
import { IMAGE_HOST_EXTENSIONS, normalizeImageHostMaxFileMb } from '@shared/imageHosts'

// 上传队列：文件选择、拖拽/粘贴、剪贴板与「发送到」图片的统一入队处理
export function useImageHostUpload({
  settings,
  activeMeta,
  activeConfigured,
  missingLabels,
  applyHistoryPage,
  loading
}) {
  const { showSuccess, showError, showWarning } = useToast()
  const route = useRoute()

  const tasks = ref<any[]>([])
  const uploading = ref(false)
  const dragging = ref(false)
  const maxSizeLabel = computed(() => `${normalizeImageHostMaxFileMb(settings.value.maxFileMb)}MB`)
  const imagePathPattern = new RegExp(`\\.(${IMAGE_HOST_EXTENSIONS.join('|')})$`, 'i')

  let dragDepth = 0
  let taskSeq = 0

  function fileName(filePath) {
    return (
      String(filePath || '')
        .split(/[\\/]/)
        .pop() || 'image'
    )
  }

  function taskStatusLabel(task) {
    if (task.status === 'uploading') return t('上传中')
    if (task.status === 'success') return t('已上传')
    return t('失败')
  }

  function updateTask(id, patch) {
    const index = tasks.value.findIndex((task) => task.id === id)
    if (index !== -1) tasks.value[index] = { ...tasks.value[index], ...patch }
  }

  function createTask(name) {
    taskSeq += 1
    return {
      id: `task-${taskSeq}`,
      name,
      status: 'uploading',
      url: '',
      error: '',
      broken: false
    }
  }

  async function startUpload(paths) {
    if (loading.value) return
    const candidates = [...new Set((paths || []).filter((item) => typeof item === 'string' && item))]
    if (!candidates.length) return
    if (uploading.value) {
      showWarning(t('已有上传任务正在进行'))
      return
    }
    if (!activeConfigured.value) {
      showWarning(t('请先完善 {name} 配置：{fields}', { name: activeMeta.value.name, fields: missingLabels.value }))
      return
    }

    const selected = candidates.slice(0, 20)
    if (candidates.length > 20) showWarning(t('单次最多上传 20 张图片，已选择前 20 张'))

    uploading.value = true
    const created = selected.map((filePath) => createTask(fileName(filePath)))
    tasks.value = [...created, ...tasks.value].slice(0, 30)

    try {
      const response = await imageHostUpload(selected)
      const results = Array.isArray(response?.results) ? response.results : []

      created.forEach((task, index) => {
        const result = results[index]
        if (!result) {
          updateTask(task.id, { status: 'error', error: response?.error || t('未返回上传结果') })
          return
        }
        if (result.success) {
          updateTask(task.id, {
            status: 'success',
            url: result.url,
            name: result.name || task.name
          })
        } else {
          updateTask(task.id, { status: 'error', error: result.error || t('上传失败') })
        }
      })

      applyHistoryPage(response?.history)

      const successCount = results.filter((result) => result?.success).length
      if (successCount > 0) {
        showSuccess(t('已上传 {count} 张图片', { count: successCount }))
      } else {
        showError(response?.error || results.find((result) => result?.error)?.error || t('上传失败'))
      }
    } catch (error) {
      created.forEach((task) => updateTask(task.id, { status: 'error', error: error?.message || t('上传失败') }))
      showError(error?.message || t('上传失败'))
    } finally {
      uploading.value = false
    }
  }

  async function uploadClipboard() {
    if (loading.value || uploading.value) return
    if (!activeConfigured.value) {
      showWarning(t('请先完善 {name} 配置：{fields}', { name: activeMeta.value.name, fields: missingLabels.value }))
      return
    }

    uploading.value = true
    const task = createTask(t('剪贴板图片'))
    tasks.value = [task, ...tasks.value].slice(0, 30)

    try {
      const response = await imageHostUploadClipboard()
      const result = response?.results?.[0]

      if (result?.success) {
        updateTask(task.id, { status: 'success', url: result.url, name: result.name || task.name })
        showSuccess(t('剪贴板图片已上传'))
      } else {
        updateTask(task.id, { status: 'error', error: response?.error || t('上传失败') })
        if (response?.error === t('剪贴板中没有图片')) {
          showWarning(t('剪贴板中没有图片'))
        } else {
          showError(response?.error || t('上传失败'))
        }
      }

      applyHistoryPage(response?.history)
    } catch (error) {
      updateTask(task.id, { status: 'error', error: error?.message || t('上传失败') })
      showError(error?.message || t('上传失败'))
    } finally {
      uploading.value = false
    }
  }

  function dataUrlToBytes(dataUrl) {
    const comma = dataUrl.indexOf(',')
    const mime = dataUrl.slice(5, comma).split(';')[0] || 'image/png'
    const binary = globalThis.atob(dataUrl.slice(comma + 1))
    const bytes = new Uint8Array(binary.length)
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
    return { mime, bytes }
  }

  // 拖入/粘贴的文件直接读取字节上传，主进程无需按路径读取任意本地文件
  async function uploadImageFiles(files) {
    if (loading.value || uploading.value) return
    const images = (Array.isArray(files) ? files : [])
      .filter(
        (file) => file && (String(file.type || '').startsWith('image/') || imagePathPattern.test(file.name || ''))
      )
      .slice(0, 20)
    if (!images.length) {
      showWarning(t('未找到可上传的图片文件'))
      return
    }
    for (const file of images) {
      try {
        const bytes = new Uint8Array(await file.arrayBuffer())
        await uploadDataImage(file.name || t('图片'), file.type || '', bytes)
      } catch (error) {
        showError(error?.message || t('读取图片失败'))
      }
    }
  }

  async function uploadDataImage(name, mime, bytes) {
    if (loading.value || uploading.value) return
    if (!activeConfigured.value) {
      showWarning(t('请先完善 {name} 配置：{fields}', { name: activeMeta.value.name, fields: missingLabels.value }))
      return
    }

    uploading.value = true
    const task = createTask(name)
    tasks.value = [task, ...tasks.value].slice(0, 30)

    try {
      const response = await imageHostUploadData({ name, mime, data: bytes })
      const result = response?.results?.[0]
      if (result?.success) {
        updateTask(task.id, { status: 'success', url: result.url, name: result.name || task.name })
        showSuccess(t('已上传 {count} 张图片', { count: 1 }))
      } else {
        updateTask(task.id, { status: 'error', error: response?.error || t('上传失败') })
        showError(response?.error || t('上传失败'))
      }
      applyHistoryPage(response?.history)
    } catch (error) {
      updateTask(task.id, { status: 'error', error: error?.message || t('上传失败') })
      showError(error?.message || t('上传失败'))
    } finally {
      uploading.value = false
    }
  }

  async function receiveSendImage(resource) {
    if (!resource) return
    if (resource.dataUrl) {
      const { mime, bytes } = dataUrlToBytes(resource.dataUrl)
      await uploadDataImage(resource.title || t('剪贴板图片'), mime, bytes)
      return
    }
    await startUpload([resource.path])
  }

  useSendReceiver(
    '/image-hosting',
    computed(() => !loading.value),
    (resource) => void receiveSendImage(resource),
    'image',
    () => route.path === '/image-hosting'
  )

  async function chooseFiles() {
    if (loading.value || uploading.value) return
    const response = await imageHostSelectFiles()
    if (!response || response.canceled) return
    await startUpload(response.paths || [])
  }

  function onDragEnter() {
    dragDepth += 1
    dragging.value = true
  }

  function onDragLeave() {
    dragDepth = Math.max(0, dragDepth - 1)
    if (dragDepth === 0) dragging.value = false
  }

  function onDrop(event) {
    dragDepth = 0
    dragging.value = false
    const files = [...(event.dataTransfer?.files || [])]
    if (!files.length) {
      showWarning(t('未找到可上传的图片文件'))
      return
    }
    void uploadImageFiles(files)
  }

  function handlePaste(event) {
    const files = [...(event.clipboardData?.files || [])]
    const itemFiles = [...(event.clipboardData?.items || [])]
      .filter((item) => item.kind === 'file' && item.type.startsWith('image/'))
      .map((item) => item.getAsFile())
      .filter(Boolean)
    const clipboardFiles = [...files, ...itemFiles]
    if (!clipboardFiles.length) return

    event.preventDefault()
    void uploadImageFiles(clipboardFiles)
  }

  onMounted(() => {
    window.addEventListener('paste', handlePaste)
  })

  onUnmounted(() => {
    window.removeEventListener('paste', handlePaste)
  })

  return {
    tasks,
    uploading,
    dragging,
    maxSizeLabel,
    taskStatusLabel,
    startUpload,
    uploadClipboard,
    receiveSendImage,
    chooseFiles,
    onDragEnter,
    onDragLeave,
    onDrop
  }
}
