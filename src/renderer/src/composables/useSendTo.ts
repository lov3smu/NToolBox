import { ref, watch } from 'vue'
import router from '@/router'
import { SEND_DEFAULT_CHANNEL, canSendResourceToChannel, normalizeSendResource } from '@shared/sendTo'

const pending = ref(null)

export const draggingKind = ref(null)

router.afterEach((to) => {
  if (pending.value && to.path !== pending.value.targetPath) pending.value = null
})

export function sendResourceTo(resource, targetPath, channel = SEND_DEFAULT_CHANNEL) {
  const normalized = normalizeSendResource(resource)
  if (!normalized || !canSendResourceToChannel(targetPath, channel, normalized.kind)) return false
  pending.value = {
    resource: normalized,
    targetPath,
    channel,
    token: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  }
  if (router.currentRoute.value.path !== targetPath) router.push(targetPath)
  return true
}

export function takeSendResource(targetPath, channel = SEND_DEFAULT_CHANNEL) {
  const entry = pending.value
  if (!entry || entry.targetPath !== targetPath || entry.channel !== channel) return null
  pending.value = null
  return entry.resource
}

export function useSendReceiver(targetPath, ready, handler, channel = SEND_DEFAULT_CHANNEL, isActive = null) {
  const isReceiverActive = () => !isActive || (typeof isActive === 'function' ? isActive() : isActive.value !== false)
  const consume = () => {
    if (ready.value === false || !isReceiverActive()) return
    const resource = takeSendResource(targetPath, channel)
    if (resource) handler(resource)
  }
  watch(
    ready,
    (value) => {
      if (value) consume()
    },
    { immediate: true }
  )
  // 目标页已挂载时再次发送不会触发路由变化，需要直接消费
  watch(pending, consume)
  // KeepAlive 缓存的页面在失活时不应抢走发送内容，激活后再消费
  if (isActive)
    watch(
      () => (typeof isActive === 'function' ? isActive() : isActive.value),
      (value) => {
        if (value) consume()
      }
    )
}

export function startResourceDrag(resource) {
  const normalized = normalizeSendResource(resource)
  draggingKind.value = normalized ? normalized.kind : null
  return normalized
}

export function endResourceDrag() {
  draggingKind.value = null
}
