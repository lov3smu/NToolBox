import { computed, nextTick, ref, watch } from 'vue'
import { t } from '@/i18n'
import { imageRead, platform as hostPlatform } from '@/api'
import { formatAccelerator, matchesAccelerator, parseAccelerator } from '@/utils/shortcut'
import { DEFAULT_SHORTCUT_ACTIONS } from '@shared/shortcutActions'
import { normalizeAiMaxAttachments, normalizeAiMaxImageMb, normalizeAiMaxTextKb } from '@shared/aiBehavior'

// 输入框、附件、快捷菜单、编辑消息与发送快捷键
export function useChatComposer({
  config,
  hasCurrentApiKey,
  modelSupportsImage,
  selectedModelInfo,
  getLoading,
  getCurrentMessages,
  generateId,
  scheduleDraftSave,
  sendMessage,
  showError
}) {
  const inputText = ref('')
  const editingMessageIndex = ref(null)
  let editDraftSnapshot = null
  const inputRef = ref(null)
  const imageInput = ref(null)
  const fileInput = ref(null)
  const attachments = ref<any[]>([])
  const attachMenuOpen = ref(false)
  const commandMenuOpen = ref(false)
  const commandMenuFromSlash = ref(false)
  const contextSummaryOpen = ref(false)

  const maxAttachments = computed(() => normalizeAiMaxAttachments(config.value?.ai.attachments.max_count))
  const maxImageBytes = computed(() => normalizeAiMaxImageMb(config.value?.ai.attachments.max_image_mb) * 1024 * 1024)
  const maxTextFileBytes = computed(() => normalizeAiMaxTextKb(config.value?.ai.attachments.max_text_kb) * 1024)
  const chatSendShortcut = computed(() => config.value?.app?.shortcuts?.chat_send || DEFAULT_SHORTCUT_ACTIONS.chat_send)
  const composerPlaceholder = computed(() => {
    const parsed = parseAccelerator(chatSendShortcut.value)
    const isPlainEnter = parsed && parsed.key === 'enter' && !parsed.mod && !parsed.ctrl && !parsed.alt && !parsed.shift
    if (isPlainEnter) return t('Enter 发送 · Shift+Enter 换行 · 支持图片与文本文件')
    return t('{shortcut} 发送 · Enter 换行 · 支持图片与文本文件', {
      shortcut: formatAccelerator(chatSendShortcut.value, hostPlatform === 'darwin')
    })
  })
  const canSend = computed(
    () => !getLoading() && hasCurrentApiKey.value && (Boolean(inputText.value.trim()) || attachments.value.length > 0)
  )
  const starterPrompts = [
    {
      get title() {
        return t('梳理工作区')
      },
      get hint() {
        return t('查看目录结构与关键文件')
      },
      icon: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
      get prompt() {
        return t('请先查看当前工作区的目录结构和关键文件，概括项目用途、技术栈与主要模块。')
      }
    },
    {
      get title() {
        return t('解释代码')
      },
      get hint() {
        return t('逐段说明实现逻辑')
      },
      icon: 'M8 6l-5 6 5 6M16 6l5 6-5 6',
      get prompt() {
        return t('请解释我接下来粘贴的代码，讲清整体流程、关键函数和潜在问题。')
      }
    },
    {
      get title() {
        return t('生成文件')
      },
      get hint() {
        return t('直接写入工作区')
      },
      icon: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6',
      get prompt() {
        return t('请在工作区创建 examples/demo.md，写入一份结构清晰的示例文档。')
      }
    },
    {
      get title() {
        return t('查阅网页')
      },
      get hint() {
        return t('读取链接并整理要点')
      },
      icon: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c2.5 2.5 3.8 5.7 3.8 9S14.5 18.5 12 21',
      get prompt() {
        return t('请查阅一个与我问题相关的最新官方文档链接，并总结关键要点。')
      }
    }
  ]

  function onComposerKeydown(e) {
    if (!matchesAccelerator(e, chatSendShortcut.value)) return
    e.preventDefault()
    sendMessage(e)
  }

  function useStarter(prompt) {
    inputText.value = prompt
    nextTick(() => {
      resizeInput()
      inputRef.value?.focus()
    })
  }

  function handleRetryRun(message) {
    if (getLoading()) return
    const list = getCurrentMessages()
    const index = list.indexOf(message)
    if (index < 0) return
    let userMessage = null
    for (let i = index - 1; i >= 0; i -= 1) {
      if (list[i]?.role === 'user') {
        userMessage = list[i]
        break
      }
    }
    if (!userMessage) return
    inputText.value = userMessage.content || ''
    attachments.value = (userMessage.attachments || []).map((att) => ({ ...att, id: generateId() }))
    void sendMessage()
  }

  function handleRetryStep(payload) {
    const step = payload?.step
    const name = String(step?.name || '').trim()
    if (!name) return
    const args = typeof step?.arguments === 'string' ? step.arguments.trim() : ''
    inputText.value = args
      ? t('上一步工具调用 {name} 失败，请据此修正并重试，原参数：\n{p0}', { name, p0: args })
      : t('上一步工具调用 {name} 失败，请据此修正并重试。', { name })
    void sendMessage()
  }

  function startEditMessage({ index, message }) {
    if (getLoading() || !message) return
    if (editingMessageIndex.value === null) {
      editDraftSnapshot = { text: inputText.value, attachments: attachments.value.slice() }
    }
    editingMessageIndex.value = index
    inputText.value = message.content || ''
    attachments.value = (message.attachments || []).map((att) => ({ ...att, id: generateId() }))
    nextTick(() => {
      resizeInput()
      const el = inputRef.value?.el
      if (!el) return
      el.focus()
      el.setSelectionRange(el.value.length, el.value.length)
    })
  }

  function cancelEditMessage() {
    if (editDraftSnapshot) {
      inputText.value = editDraftSnapshot.text
      attachments.value = editDraftSnapshot.attachments
    }
    editDraftSnapshot = null
    editingMessageIndex.value = null
    nextTick(() => resizeInput())
  }

  function resizeInput() {
    const el = inputRef.value?.el
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`
  }

  function chooseImages() {
    attachMenuOpen.value = false
    imageInput.value?.click()
  }

  function chooseFiles() {
    attachMenuOpen.value = false
    fileInput.value?.click()
  }

  function toggleCommandMenu() {
    commandMenuFromSlash.value = false
    commandMenuOpen.value = !commandMenuOpen.value
  }

  function insertCommandTemplate(template) {
    const rest = inputText.value.startsWith('/') ? inputText.value.slice(1) : inputText.value
    inputText.value = `${template}${rest}`
    commandMenuOpen.value = false
    commandMenuFromSlash.value = false
    nextTick(() => {
      resizeInput()
      const el = inputRef.value?.el
      if (!el) return
      el.focus()
      el.setSelectionRange(el.value.length, el.value.length)
    })
  }

  function onImagePicked(e) {
    const files = Array.from(e.target.files || [])
    e.target.value = ''
    addFiles(files, 'image')
  }

  function onFilePicked(e) {
    const files = Array.from(e.target.files || [])
    e.target.value = ''
    addFiles(files, 'file')
  }

  function removeAttachment(id) {
    attachments.value = attachments.value.filter((att) => att.id !== id)
  }

  function readAsDataUrl(file: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result as string)
      reader.onerror = () => reject(reader.error || new Error(t('读取失败')))
      reader.readAsDataURL(file)
    })
  }

  function loadImage(src: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const image = new window.Image()
      image.onload = () => resolve(image)
      image.onerror = reject
      image.src = src
    })
  }

  async function prepareImage(file: Blob): Promise<string> {
    const dataUrl = await readAsDataUrl(file)
    if (file.type === 'image/svg+xml' || file.type === 'image/gif') return dataUrl

    const image = await loadImage(dataUrl)
    const maxEdge = 1024
    const scale = Math.min(1, maxEdge / Math.max(image.width, image.height))
    if (scale === 1 && file.size <= 1024 * 1024) return dataUrl

    const canvas = document.createElement('canvas')
    canvas.width = Math.round(image.width * scale)
    canvas.height = Math.round(image.height * scale)
    const context = canvas.getContext('2d')
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', 0.82)
  }

  function clipboardImageFiles(clipboard: DataTransfer | null): File[] {
    if (!clipboard) return []
    const files = Array.from(clipboard.files || []).filter((file) => file.type.startsWith('image/'))
    if (files.length) return files
    return Array.from(clipboard.items || [])
      .filter((item) => item.kind === 'file' && item.type.startsWith('image/'))
      .map((item) => item.getAsFile())
      .filter(Boolean)
  }

  function onComposerPaste(event: ClipboardEvent) {
    const files = clipboardImageFiles(event.clipboardData)
    if (!files.length) return
    event.preventDefault()
    addFiles(files, 'image')
  }

  async function addFiles(files, kindHint) {
    const attachmentLimit = maxAttachments.value
    const imageLimit = maxImageBytes.value
    const textLimit = maxTextFileBytes.value
    for (const file of files) {
      if (attachments.value.length >= attachmentLimit) {
        showError(t('最多添加 {count} 个附件', { count: attachmentLimit }))
        break
      }

      const isImage = kindHint === 'image' || file.type.startsWith('image/')
      if (isImage) {
        if (!modelSupportsImage.value) {
          showError(
            t('{model} 未启用图片输入，可在设置 > 模型中开启', {
              model: selectedModelInfo.value?.name || t('当前模型')
            })
          )
          continue
        }
        if (file.size > imageLimit) {
          showError(t('{name} 超过 {size}MB，已跳过', { name: file.name, size: Math.round(imageLimit / 1024 / 1024) }))
          continue
        }
        try {
          const dataUrl = await prepareImage(file)
          attachments.value.push({ id: generateId(), kind: 'image', name: file.name, size: file.size, dataUrl })
        } catch {
          showError(t('无法读取图片 {name}', { name: file.name }))
        }
      } else {
        if (file.size > textLimit) {
          showError(t('{name} 超过 {size}KB，已跳过', { name: file.name, size: Math.round(textLimit / 1024) }))
          continue
        }
        try {
          const content = await file.text()
          attachments.value.push({ id: generateId(), kind: 'file', name: file.name, size: file.size, content })
        } catch {
          showError(t('无法读取文件 {name}', { name: file.name }))
        }
      }
    }
    await nextTick()
    resizeInput()
  }

  async function receiveSendImage(resource) {
    if (!resource) return
    if (!modelSupportsImage.value) {
      showError(
        t('{model} 未启用图片输入，可在设置 > 模型中开启', { model: selectedModelInfo.value?.name || t('当前模型') })
      )
      return
    }
    const attachmentLimit = maxAttachments.value
    if (attachments.value.length >= attachmentLimit) {
      showError(t('最多添加 {count} 个附件', { count: attachmentLimit }))
      return
    }
    const imageLimit = maxImageBytes.value
    try {
      let dataUrl = ''
      let size = 0
      if (resource.dataUrl) {
        dataUrl = resource.dataUrl
        size = Math.ceil(((dataUrl.length - dataUrl.indexOf(',') - 1) * 3) / 4)
      } else {
        const res = await imageRead(resource.path)
        if (!res?.success) {
          showError(res?.error || t('读取图片失败'))
          return
        }
        const blob = new Blob([res.data], { type: res.mime || 'image/png' })
        size = blob.size
        dataUrl = await prepareImage(blob)
      }
      if (size > imageLimit) {
        showError(
          t('{name} 超过 {size}MB，已跳过', { name: resource.title, size: Math.round(imageLimit / 1024 / 1024) })
        )
        return
      }
      attachments.value.push({ id: generateId(), kind: 'image', name: resource.title || t('图片'), size, dataUrl })
      await nextTick()
      resizeInput()
      inputRef.value?.focus()
    } catch {
      showError(t('无法读取图片 {name}', { name: resource.title || '' }))
    }
  }

  function closePlusMenu() {
    attachMenuOpen.value = false
    commandMenuOpen.value = false
    commandMenuFromSlash.value = false
  }

  watch(inputText, (value) => {
    if (value === '/') {
      commandMenuFromSlash.value = true
      commandMenuOpen.value = true
      return
    }
    if (commandMenuFromSlash.value && !value.startsWith('/')) {
      commandMenuOpen.value = false
      commandMenuFromSlash.value = false
    }
  })

  watch(inputText, () => {
    scheduleDraftSave()
  })

  watch(editingMessageIndex, (value) => {
    if (value === null) editDraftSnapshot = null
  })

  return {
    inputText,
    editingMessageIndex,
    inputRef,
    imageInput,
    fileInput,
    attachments,
    attachMenuOpen,
    commandMenuOpen,
    commandMenuFromSlash,
    contextSummaryOpen,
    maxAttachments,
    maxImageBytes,
    maxTextFileBytes,
    chatSendShortcut,
    composerPlaceholder,
    canSend,
    starterPrompts,
    onComposerKeydown,
    useStarter,
    handleRetryRun,
    handleRetryStep,
    startEditMessage,
    cancelEditMessage,
    resizeInput,
    chooseImages,
    chooseFiles,
    toggleCommandMenu,
    insertCommandTemplate,
    onImagePicked,
    onFilePicked,
    removeAttachment,
    onComposerPaste,
    addFiles,
    receiveSendImage,
    closePlusMenu
  }
}
