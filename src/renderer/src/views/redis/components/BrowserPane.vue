<template>
  <div class="browser-pane">
    <section class="key-list-panel">
      <div class="list-toolbar">
        <AppInput
          v-model="page.browser.scanPattern"
          size="sm"
          prefix-icon="search"
          clearable
          mono
          :placeholder="t('匹配模式，如 user:*')"
          @keydown.enter="page.browser.refreshKeys()"
        />
        <div class="list-toolbar-row">
          <AppSelect
            :model-value="page.browser.scanType"
            :options="typeOptions"
            size="sm"
            class="type-filter"
            @update:model-value="page.browser.scanType = $event"
          />
          <AppSelect
            :model-value="String(page.browser.scanCount)"
            :options="scanCountOptions"
            size="sm"
            class="count-filter"
            @update:model-value="page.browser.scanCount = Number($event)"
          />
          <div class="toolbar-spacer" />
          <div class="view-toggle" role="group" :aria-label="t('视图')">
            <button
              type="button"
              class="view-toggle-btn"
              :class="{ active: page.browser.viewMode === 'tree' }"
              :title="t('树视图')"
              @click="page.browser.setViewMode('tree')"
            >
              <AppIcon name="list-tree" />
            </button>
            <button
              type="button"
              class="view-toggle-btn"
              :class="{ active: page.browser.viewMode === 'list' }"
              :title="t('列表视图')"
              @click="page.browser.setViewMode('list')"
            >
              <AppIcon name="list" />
            </button>
          </div>
          <AppButton
            icon
            size="sm"
            :title="t('新建键')"
            :disabled="!page.connected"
            @click="page.browser.startCreateKey()"
          >
            <AppIcon name="plus" />
          </AppButton>
          <AppButton icon size="sm" :title="t('刷新')" :disabled="!page.connected" @click="page.browser.refreshKeys()">
            <AppIcon name="refresh" />
          </AppButton>
        </div>
      </div>

      <div class="key-list" @scroll="onListScroll">
        <template v-if="page.browser.viewMode === 'tree'">
          <template v-for="row in page.browser.treeRows" :key="row.id">
            <div
              v-if="row.folder"
              class="key-row folder-row"
              :class="{ collapsed: page.browser.isFolderCollapsed(row.id) }"
              :style="{ paddingLeft: 8 + row.depth * 14 + 'px' }"
              role="button"
              tabindex="0"
              :aria-expanded="!page.browser.isFolderCollapsed(row.id)"
              @click="page.browser.toggleFolder(row.id)"
              @keydown.enter.prevent="page.browser.toggleFolder(row.id)"
            >
              <AppIcon name="chevron-right" class="folder-chevron" />
              <AppIcon name="folder" class="folder-icon" />
              <span class="folder-name" :title="row.label">{{ row.label }}</span>
            </div>
            <div
              v-else
              class="key-row"
              :class="{ active: row.key === page.browser.selectedKey }"
              :style="{ paddingLeft: 8 + row.depth * 14 + 'px' }"
              @click="page.browser.selectKey(row.key)"
              @contextmenu.prevent="page.browser.showKeyMenu($event, row)"
            >
              <AppIcon name="key" class="key-icon" :class="`tone-${redisTypeTone(row.type)}`" />
              <span class="key-name" :title="row.key">{{ row.label }}</span>
              <span class="key-type" :class="`tone-${redisTypeTone(row.type)}`">{{ redisTypeLabel(row.type) }}</span>
              <button
                v-if="!page.readOnly"
                type="button"
                class="key-row-delete"
                :title="t('删除键')"
                @click.stop="page.browser.askDeleteKey(row.key)"
              >
                <AppIcon name="trash" />
              </button>
            </div>
          </template>
        </template>

        <template v-else>
          <div
            v-for="item in page.browser.keys"
            :key="item.key"
            class="key-row"
            :class="{ active: item.key === page.browser.selectedKey }"
            @click="page.browser.selectKey(item.key)"
            @contextmenu.prevent="page.browser.showKeyMenu($event, item)"
          >
            <AppIcon name="key" class="key-icon" :class="`tone-${redisTypeTone(item.type)}`" />
            <span class="key-name" :title="item.key">{{ item.key }}</span>
            <span class="key-type" :class="`tone-${redisTypeTone(item.type)}`">{{ redisTypeLabel(item.type) }}</span>
            <button
              v-if="!page.readOnly"
              type="button"
              class="key-row-delete"
              :title="t('删除键')"
              @click.stop="page.browser.askDeleteKey(item.key)"
            >
              <AppIcon name="trash" />
            </button>
          </div>
        </template>

        <div v-if="!page.connected" class="list-placeholder">
          <AppIcon name="plug" />
          <p>{{ t('连接 Redis 后可浏览键') }}</p>
          <AppButton v-if="page.selectedConnection" size="sm" variant="primary" @click="page.connectionsApi.connect()">
            {{ t('连接') }}
          </AppButton>
        </div>
        <div v-else-if="page.browser.scanLoading && !page.browser.keys.length" class="list-placeholder">
          <p>{{ t('正在扫描…') }}</p>
        </div>
        <div v-else-if="!page.browser.keys.length" class="list-placeholder">
          <AppIcon name="search-x" />
          <p>{{ t('没有找到键') }}</p>
        </div>

        <div v-if="page.connected && !page.browser.scanDone" class="load-more">
          <AppButton
            size="sm"
            variant="secondary"
            :disabled="page.browser.scanLoading"
            @click="page.browser.loadMoreKeys()"
          >
            {{ page.browser.scanLoading ? t('加载中…') : t('加载更多') }}
          </AppButton>
        </div>
        <div v-else-if="page.connected && page.browser.keys.length" class="list-end">
          {{ t('已加载 {count} 个键', { count: page.browser.totalLoaded }) }}
        </div>
      </div>
    </section>

    <KeyDetailPane />
  </div>
</template>

<script setup lang="ts">
import { computed, inject, onMounted } from 'vue'
import { t } from '@/i18n'
import { AppButton, AppIcon, AppInput, AppSelect } from '@/components'
import { REDIS_KEY_TYPES, REDIS_SCAN_COUNTS } from '@shared/redisClient'
import { REDIS_PAGE_KEY } from '../redisState'
import { redisTypeLabel, redisTypeTone } from '../redisFormat'
import KeyDetailPane from './KeyDetailPane.vue'

const page: any = inject(REDIS_PAGE_KEY)

const typeOptions = computed(() => [
  { value: '', label: t('全部类型') },
  ...REDIS_KEY_TYPES.map((type) => ({ value: type, label: redisTypeLabel(type) }))
])
const scanCountOptions = computed(() =>
  REDIS_SCAN_COUNTS.map((count) => ({ value: String(count), label: String(count) }))
)

onMounted(() => {
  if (page.connected && !page.browser.keys.length) void page.browser.refreshKeys()
})

function onListScroll(event) {
  if (!page.connected || page.browser.scanDone || page.browser.scanLoading) return
  const el = event.target
  if (el.scrollTop + el.clientHeight >= el.scrollHeight - 40) void page.browser.loadMoreKeys()
}
</script>
