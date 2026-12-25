import { computed, ref } from 'vue'
import { t } from '@/i18n'
import { redisPubsub } from '@/ipc'
import { unwrapResult } from './redisState'

const MAX_MESSAGES = 500

export function useRedisPubsub(state) {
  const { selectedConnection, connected, activeDb, showError, showSuccess } = state

  const channel = ref('')
  const message = ref('')
  const subscriptions = ref<any[]>([])
  const messages = ref<any[]>([])
  const autoScroll = ref(true)

  const currentName = computed(() => selectedConnection.value?.name || '')
  const currentSubscriptions = computed(() => subscriptions.value.filter((item) => item.name === currentName.value))
  const channels = computed(() =>
    currentSubscriptions.value.filter((item) => !item.pattern).map((item) => item.channel)
  )
  const patterns = computed(() => currentSubscriptions.value.filter((item) => item.pattern).map((item) => item.channel))

  const visibleMessages = computed(() => messages.value.filter((item) => item.name === currentName.value))

  function requireConnection() {
    if (!selectedConnection.value || !connected.value) {
      showError(t('请先连接 Redis'))
      return null
    }
    return selectedConnection.value
  }

  async function subscribe(pattern = false, channelName = undefined) {
    const name = String(channelName ?? channel.value ?? '').trim()
    if (!name) {
      showError(t('频道不能为空'))
      return
    }
    const connection = requireConnection()
    if (!connection) return
    if (
      subscriptions.value.some(
        (item) => item.name === connection.name && item.channel === name && item.pattern === pattern
      )
    ) {
      return
    }
    try {
      unwrapResult(
        await redisPubsub(connection.name, {
          action: pattern ? 'psubscribe' : 'subscribe',
          channel: name,
          db: activeDb.value
        })
      )
      subscriptions.value.push({ name: connection.name, channel: name, pattern })
      if (channelName === undefined) channel.value = ''
      showSuccess(pattern ? t('已订阅模式 {name}', { name }) : t('已订阅频道 {name}', { name }))
    } catch (error) {
      showError(error?.message || t('订阅失败'))
    }
  }

  async function unsubscribe(entry) {
    try {
      unwrapResult(
        await redisPubsub(entry.name, {
          action: entry.pattern ? 'punsubscribe' : 'unsubscribe',
          channel: entry.channel
        })
      )
    } catch (error) {
      showError(error?.message || t('取消订阅失败'))
    }
    subscriptions.value = subscriptions.value.filter(
      (item) => !(item.name === entry.name && item.channel === entry.channel && item.pattern === entry.pattern)
    )
  }

  async function publish(publishChannel = undefined, publishMessage = undefined) {
    const channelName = String(publishChannel ?? channel.value ?? '').trim()
    if (!channelName) {
      showError(t('频道不能为空'))
      return
    }
    const connection = requireConnection()
    if (!connection) return
    try {
      const result = unwrapResult(
        await redisPubsub(connection.name, {
          action: 'publish',
          channel: channelName,
          message: String(publishMessage ?? message.value ?? ''),
          db: activeDb.value
        })
      )
      showSuccess(t('已发布到 {count} 个订阅者', { count: result.receivers ?? 0 }))
    } catch (error) {
      showError(error?.message || t('发布失败'))
    }
  }

  function receive(payload) {
    if (!payload || typeof payload.channel !== 'string') return
    messages.value.push(payload)
    if (messages.value.length > MAX_MESSAGES) messages.value.splice(0, messages.value.length - MAX_MESSAGES)
  }

  function clearMessages() {
    messages.value = []
  }

  async function unsubscribeAll() {
    const pending = [...subscriptions.value]
    subscriptions.value = []
    for (const entry of pending) {
      try {
        await redisPubsub(entry.name, {
          action: entry.pattern ? 'punsubscribe' : 'unsubscribe',
          channel: entry.channel
        })
      } catch {
        // 页面卸载时尽力清理，不阻塞
      }
    }
  }

  return {
    channel,
    message,
    subscriptions,
    channels,
    patterns,
    messages,
    visibleMessages,
    autoScroll,
    subscribe,
    unsubscribe,
    publish,
    receive,
    clearMessages,
    unsubscribeAll
  }
}
