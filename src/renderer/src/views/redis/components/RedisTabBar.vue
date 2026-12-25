<template>
  <div class="panel-header">
    <div class="tabs-container" role="tablist">
      <div
        v-for="tab in tabs"
        :key="tab.value"
        class="tab-item"
        :class="{ active: page.activeTab === tab.value }"
        role="tab"
        :aria-selected="page.activeTab === tab.value"
        :title="t(tab.label)"
        @click="page.activeTab = tab.value"
      >
        <AppIcon :name="tab.icon" class="tab-icon" />
        <span class="tab-name">{{ t(tab.label) }}</span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { inject } from 'vue'
import { t } from '@/i18n'
import { AppIcon } from '@/components'
import { REDIS_PAGE_KEY } from '../redisState'
import { REDIS_TABS } from '../redisTabs'

const page: any = inject(REDIS_PAGE_KEY)
const tabs = REDIS_TABS
</script>
