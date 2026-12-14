<template>
  <div class="status-bar" :style="{ '--redis-sidebar-width': `${sidebar.sidebarWidth}px` }">
    <div class="status-left">
      <div class="status-connection">
        <template v-if="page.selectedConnection">
          <span class="status-item">
            <AppIcon name="redis" class="status-icon" />
            {{ page.selectedConnection.name }}
          </span>
          <span class="status-divider">|</span>
          <span :class="['status-item', page.connected ? 'connected' : 'disconnected']">
            {{ page.connected ? t('已连接') : t('未连接') }}
          </span>
          <span class="status-divider">|</span>
          <span class="status-item">{{ t('数据库') }} {{ page.activeDb }}</span>
          <span v-if="page.readOnly" class="status-readonly">{{ t('只读') }}</span>
        </template>
        <span v-else class="status-item empty">
          {{ t('共 {count} 个连接', { count: page.connections.length }) }}
        </span>
      </div>
      <div class="status-summary">
        <span v-if="page.connected" class="status-chip">
          {{ t('当前库键数') }} <b>{{ page.server.dbSize }}</b>
        </span>
        <span v-if="page.browser.totalLoaded" class="status-chip">
          {{ t('已加载 {count} 个键', { count: page.browser.totalLoaded }) }}
        </span>
        <span v-if="subscriptionCount" class="status-chip">
          {{ t('订阅 {count} 个频道', { count: subscriptionCount }) }}
        </span>
      </div>
    </div>
    <div class="status-right">
      <span v-if="page.server.loadedAt" class="status-time">{{ t('INFO 更新于') }} {{ infoTime }}</span>
      <span class="status-time">{{ page.busy ? t('处理中…') : t('就绪') }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, inject } from 'vue'
import { t } from '@/i18n'
import { AppIcon } from '@/components'
import { REDIS_PAGE_KEY } from '../redisState'

const page: any = inject(REDIS_PAGE_KEY)
const sidebar = page.sidebar

const subscriptionCount = computed(() => page.pubsub.channels.length + page.pubsub.patterns.length)

const infoTime = computed(() =>
  new Date(page.server.loadedAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
)
</script>
