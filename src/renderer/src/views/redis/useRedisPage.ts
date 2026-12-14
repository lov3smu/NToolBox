import { onBeforeUnmount, onMounted, reactive, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { getConfig, onRedisMessage, onRedisStateChanged, patchConfig } from '@/ipc'
import { normalizeRedisScanCount } from '@shared/redisClient'
import { parseToolPageDraft } from '@shared/toolLinks'
import { createRedisState, recordConnectionActive } from './redisState'
import { useRedisConnections } from './useRedisConnections'
import { useRedisSidebar } from './useRedisSidebar'
import { useRedisBrowser } from './useRedisBrowser'
import { useRedisConsole } from './useRedisConsole'
import { useRedisPubsub } from './useRedisPubsub'
import { useRedisServer } from './useRedisServer'

export function useRedisPage() {
  const route = useRoute()
  const router = useRouter()
  const state = createRedisState()
  const browser = useRedisBrowser(state)
  const consoleApi = useRedisConsole(state)
  const pubsub = useRedisPubsub(state)
  const server = useRedisServer(state)

  const connectionsApi = useRedisConnections(state, {
    onConnected: async () => {
      await browser.refreshKeys()
      void server.refresh({ silent: true })
    },
    onDisconnected: () => {
      browser.resetForConnectionChange()
      server.reset()
    },
    onDbChanged: async () => {
      await browser.refreshKeys()
      void server.refresh({ silent: true })
    },
    onAllClosed: () => {
      browser.resetForConnectionChange()
      server.reset()
    }
  })

  const sidebar = useRedisSidebar(state, { connectionsApi, server })

  const offState = onRedisStateChanged((payload) => {
    if (!payload || typeof payload.name !== 'string') return
    recordConnectionActive(state.connections.value, payload.name, payload.connected === true)
  })
  const offMessage = onRedisMessage((payload) => pubsub.receive(payload))

  watch(
    () => state.selectedName.value,
    () => {
      const connection = state.selectedConnection.value
      state.activeDb.value = connection?.db ?? 0
      browser.resetForConnectionChange()
      server.reset()
    }
  )

  watch(
    () => browser.scanCount.value,
    (value) => {
      void patchConfig({ redis: { scan_count: normalizeRedisScanCount(value) } })
    }
  )

  function consumeRouteDraft() {
    const raw = typeof route.query.draft === 'string' ? route.query.draft : ''
    if (!raw) return
    const draft = parseToolPageDraft('redis', raw)
    const query = { ...route.query }
    delete query.draft
    router.replace({ path: route.path, query })
    if (draft) connectionsApi.startCreateFromDraft(draft)
  }

  watch(
    () => route.query.draft,
    () => consumeRouteDraft()
  )

  onMounted(async () => {
    const config = await getConfig()
    browser.scanCount.value = normalizeRedisScanCount(config.redis?.scan_count)
    await connectionsApi.loadConnections()
    consumeRouteDraft()
  })

  onBeforeUnmount(() => {
    offState()
    offMessage()
    void pubsub.unsubscribeAll()
  })

  return reactive({
    ...state,
    connectionsApi,
    sidebar,
    browser,
    console: consoleApi,
    pubsub,
    server
  })
}
