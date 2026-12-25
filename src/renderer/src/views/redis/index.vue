<template>
  <PageLayout tool-path="/redis" page-class="redis-page">
    <template #actions>
      <div class="header-shortcuts">
        <button type="button" class="shortcut-item" :title="t('新建连接')" @click="page.connectionsApi.startCreate()">
          <AppIcon name="plus" class="shortcut-icon" />
          <span class="shortcut-text">{{ t('新建连接') }}</span>
        </button>
        <button type="button" class="shortcut-item" :title="t('刷新')" @click="page.sidebar.refreshSidebar()">
          <AppIcon name="refresh" class="shortcut-icon" />
          <span class="shortcut-text">{{ t('刷新') }}</span>
        </button>
        <button type="button" class="shortcut-item" :title="t('关闭所有连接')" @click="page.sidebar.handleCloseAll()">
          <AppIcon name="power" class="shortcut-icon" />
          <span class="shortcut-text">{{ t('关闭所有连接') }}</span>
        </button>
      </div>
    </template>

    <div class="main-content">
      <RedisSidebar />
      <div class="main-panel">
        <RedisTabBar />
        <div class="redis-panels">
          <BrowserPane v-if="page.activeTab === 'browser'" />
          <ConsolePane v-else-if="page.activeTab === 'console'" />
          <PubsubPane v-else-if="page.activeTab === 'pubsub'" />
          <ServerPane v-else />
        </div>
      </div>
    </div>

    <RedisStatusBar />

    <ConnectionDialog />
    <CreateKeyDialog />
    <RedisContextMenu />
    <RedisKeyContextMenu />
  </PageLayout>
</template>

<script setup lang="ts">
defineOptions({ name: 'Redis' })
import { provide, watch } from 'vue'
import { t } from '@/i18n'
import { PageLayout, AppIcon } from '@/components'
import { useRedisPage } from './useRedisPage'
import { REDIS_PAGE_KEY } from './redisState'
import RedisSidebar from './components/RedisSidebar.vue'
import RedisTabBar from './components/RedisTabBar.vue'
import RedisStatusBar from './components/RedisStatusBar.vue'
import RedisContextMenu from './components/RedisContextMenu.vue'
import RedisKeyContextMenu from './components/RedisKeyContextMenu.vue'
import BrowserPane from './components/BrowserPane.vue'
import ConsolePane from './components/ConsolePane.vue'
import PubsubPane from './components/PubsubPane.vue'
import ServerPane from './components/ServerPane.vue'
import ConnectionDialog from './components/ConnectionDialog.vue'
import CreateKeyDialog from './components/CreateKeyDialog.vue'
import './styles/redis.css'

const page = useRedisPage()
provide(REDIS_PAGE_KEY, page)

watch(
  () => page.activeTab,
  (tab) => {
    if (tab === 'server' && page.connected && !page.server.sections.length) void page.server.refresh()
  }
)
</script>
