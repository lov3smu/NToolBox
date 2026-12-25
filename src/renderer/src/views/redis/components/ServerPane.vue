<template>
  <div class="server-pane">
    <div class="server-toolbar">
      <AppInput
        v-model="filter"
        size="sm"
        prefix-icon="search"
        clearable
        :placeholder="t('过滤指标')"
        class="filter-input"
      />
      <div class="toolbar-spacer" />
      <span v-if="page.server.loadedAt" class="loaded-at">{{
        t('更新于 {time}', { time: formatTime(page.server.loadedAt) })
      }}</span>
      <AppButton
        size="sm"
        variant="secondary"
        :disabled="!page.connected || page.server.loading"
        @click="page.server.refresh()"
      >
        <AppIcon name="refresh" />
        <span>{{ page.server.loading ? t('读取中…') : t('刷新') }}</span>
      </AppButton>
      <AppButton size="sm" variant="secondary" :disabled="!page.server.info" @click="copyInfo">
        <AppIcon name="copy" />
        <span>{{ t('复制 INFO') }}</span>
      </AppButton>
    </div>

    <div v-if="!page.connected" class="server-placeholder">
      <AppIcon name="activity" class="placeholder-icon" />
      <h4>{{ t('未连接') }}</h4>
      <p>{{ t('连接 Redis 后可查看服务器信息') }}</p>
    </div>

    <div v-else-if="!page.server.sections.length" class="server-placeholder">
      <AppIcon name="activity" class="placeholder-icon" />
      <p>{{ t('点击刷新获取服务器 INFO 信息') }}</p>
      <AppButton size="sm" variant="primary" :disabled="page.server.loading" @click="page.server.refresh()">
        {{ page.server.loading ? t('读取中…') : t('刷新') }}
      </AppButton>
    </div>

    <div v-else class="server-content">
      <div class="overview-grid">
        <div v-for="card in page.server.overview" :key="card.label" class="overview-card">
          <span class="overview-label">{{ card.label }}</span>
          <span class="overview-value mono" :title="card.value">{{ card.value }}</span>
        </div>
      </div>

      <div v-for="section in visibleSections" :key="section.name" class="info-section">
        <h4 class="info-section-title">{{ section.name }}</h4>
        <div class="info-rows">
          <div v-for="entry in section.entries" :key="entry.key" class="info-row">
            <span class="info-key mono">{{ entry.key }}</span>
            <span class="info-value mono" :title="entry.value">{{ entry.value }}</span>
          </div>
        </div>
      </div>
      <div v-if="!visibleSections.length" class="server-placeholder">
        <p>{{ t('没有匹配的指标') }}</p>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, inject, ref } from 'vue'
import { t } from '@/i18n'
import { AppButton, AppIcon, AppInput } from '@/components'
import { copyToClipboard } from '@/ipc'
import { REDIS_PAGE_KEY } from '../redisState'

const page: any = inject(REDIS_PAGE_KEY)

const filter = ref('')

const visibleSections = computed(() => {
  const query = filter.value.trim().toLowerCase()
  if (!query) return page.server.sections
  return page.server.sections
    .map((section) => ({
      name: section.name,
      entries: (section.entries || []).filter(
        (entry) => String(entry.key).toLowerCase().includes(query) || String(entry.value).toLowerCase().includes(query)
      )
    }))
    .filter((section) => section.entries.length > 0)
})

function formatTime(at) {
  const date = new Date(Number(at) || Date.now())
  return date.toLocaleTimeString()
}

function copyInfo() {
  if (page.server.info) void copyToClipboard(page.server.info)
}
</script>
