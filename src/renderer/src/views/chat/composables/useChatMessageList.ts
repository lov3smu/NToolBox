import { computed, nextTick, onBeforeUnmount, ref } from 'vue'
import { t } from '@/i18n'
import { copyToClipboard } from '@/utils/clipboard'

// 消息列表与问题定位栏：滚动跟随、问题跳转、复制消息、发送到其他页面
export function useChatMessageList({
  getCurrentSession,
  getSessions,
  workspaceLabel,
  scheduleScrollSave,
  showSuccess,
  showError
}) {
  const messageListRef = ref(null)
  const messagesContainer = computed(() => messageListRef.value?.messagesContainer || null)
  const questionRail = ref(null)
  const questionList = ref(null)
  const atBottom = ref(true)
  const hoveredQuestion = ref(null)
  const questionTipTop = ref(0)
  const sendMenu = ref({ show: false, x: 0, y: 0 })
  const sendResource = ref(null)
  const BOTTOM_THRESHOLD = 32
  let scrollFrame = 0
  let scrollFrameForce = false

  const currentMessages = computed(() => getCurrentSession()?.messages || [])
  const emptyWorkspaceLabel = computed(() => {
    const workspace = getCurrentSession()?.workspace
    return workspace ? workspaceLabel(workspace) : ''
  })
  const pendingApprovals = computed(() => {
    const list: any[] = []
    // 汇总所有会话的待审批，后台会话的审批也能在标题栏和审批栏看到
    for (const session of getSessions()) {
      for (const message of session.messages || []) {
        for (const approval of message.approvals || []) {
          if (approval.status === 'pending') list.push(approval)
        }
      }
    }
    return list
  })
  const questions = computed(() =>
    currentMessages.value.reduce((list, message, index) => {
      if (message.role === 'user') {
        list.push({ index, text: questionText(message) })
      }
      return list
    }, [])
  )
  const turnCount = computed(() => currentMessages.value.filter((message) => message.role === 'user').length)

  function openMessageSendMenu({ message, event }) {
    if (!message?.content?.trim()) return
    sendResource.value = { kind: 'text', title: t('AI 回复'), text: message.content }
    const rect = event.currentTarget.getBoundingClientRect()
    sendMenu.value = { show: true, x: rect.right - 252, y: rect.bottom + 6 }
  }

  function onMessageSendDone(target) {
    showSuccess(t('已发送到 {name}', { name: t(target.name) }))
  }

  function isNearBottom(container: HTMLElement) {
    return container.scrollHeight - container.scrollTop - container.clientHeight < BOTTOM_THRESHOLD
  }

  function cancelScrollFrame() {
    if (scrollFrame) {
      window.cancelAnimationFrame(scrollFrame)
      scrollFrame = 0
    }
    scrollFrameForce = false
  }

  function scheduleScroll(force = false) {
    if (force) scrollFrameForce = true
    if (scrollFrame) return
    scrollFrame = window.requestAnimationFrame(() => {
      const forced = scrollFrameForce
      scrollFrame = 0
      scrollFrameForce = false
      const container = messagesContainer.value
      if (!container) return
      if (!forced && !atBottom.value) return
      container.scrollTop = container.scrollHeight
      atBottom.value = true
    })
  }

  function scrollToBottom() {
    scheduleScroll(true)
  }

  function followBottom() {
    if (!atBottom.value) return
    scheduleScroll(false)
  }

  onBeforeUnmount(cancelScrollFrame)

  function questionText(message) {
    const text = (message.content || '').trim()
    if (text) return text
    const attachments = message.attachments || []
    if (attachments.length === 0) return t('空消息')
    return attachments
      .map((attachment) =>
        attachment.kind === 'image'
          ? t('[图片] {name}', { name: attachment.name })
          : t('[文件] {name}', { name: attachment.name })
      )
      .join('\n')
  }

  function handleMessagesScroll() {
    const container = messagesContainer.value
    if (!container) return
    const nearBottom = isNearBottom(container)
    atBottom.value = nearBottom
    if (!nearBottom && scrollFrame && !scrollFrameForce) {
      window.cancelAnimationFrame(scrollFrame)
      scrollFrame = 0
    }
    scheduleScrollSave()
  }

  async function jumpToQuestion(index) {
    const container = messagesContainer.value
    if (!container) return
    cancelScrollFrame()
    messageListRef.value?.revealMessage?.(index)
    await nextTick()
    const target = container.querySelector(`[data-message-index="${index}"]`)
    if (!target) return
    const rawTop = target.getBoundingClientRect().top - container.getBoundingClientRect().top + container.scrollTop - 8
    const maxTop = Math.max(0, container.scrollHeight - container.clientHeight)
    const top = Math.min(Math.max(rawTop, 0), maxTop)
    atBottom.value = maxTop - top < BOTTOM_THRESHOLD
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true
    container.scrollTo({ top, behavior: reduceMotion ? 'auto' : 'smooth' })
  }

  function scrollToLatest() {
    scrollToBottom()
  }

  function showQuestionTip(question, event) {
    const rail = questionRail.value
    if (!rail) return
    const railRect = rail.getBoundingClientRect()
    const markerRect = event.currentTarget.getBoundingClientRect()
    const center = markerRect.top - railRect.top + markerRect.height / 2
    hoveredQuestion.value = question
    questionTipTop.value = Math.round(Math.min(Math.max(center, 44), railRect.height - 44))
  }

  function hideQuestionTip() {
    hoveredQuestion.value = null
  }

  async function copyMessage(content) {
    const success = await copyToClipboard(content)
    if (success) {
      showSuccess(t('已复制到剪贴板'))
    } else {
      showError(t('复制失败'))
    }
  }

  return {
    messageListRef,
    messagesContainer,
    questionRail,
    questionList,
    atBottom,
    hoveredQuestion,
    questionTipTop,
    sendMenu,
    sendResource,
    currentMessages,
    emptyWorkspaceLabel,
    pendingApprovals,
    questions,
    turnCount,
    openMessageSendMenu,
    onMessageSendDone,
    scrollToBottom,
    followBottom,
    handleMessagesScroll,
    jumpToQuestion,
    scrollToLatest,
    showQuestionTip,
    hideQuestionTip,
    copyMessage
  }
}
