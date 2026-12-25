<template>
  <section class="key-detail-panel">
    <div v-if="!page.connected" class="detail-placeholder">
      <AppIcon name="redis" class="placeholder-icon" />
      <h4>{{ t('未连接') }}</h4>
      <p>{{ t('选择左侧连接并连接后，即可浏览和编辑 Redis 数据') }}</p>
    </div>

    <div v-else-if="!page.browser.selectedKey" class="detail-placeholder">
      <AppIcon name="key" class="placeholder-icon" />
      <h4>{{ t('未选择键') }}</h4>
      <p>{{ t('在左侧键列表中选择一个键查看详情') }}</p>
    </div>

    <template v-else>
      <header class="detail-header">
        <div class="detail-title-row">
          <AppIcon name="key" class="detail-key-icon" />
          <span class="detail-key" :title="page.browser.selectedKey">{{ page.browser.selectedKey }}</span>
          <CopyButton class="detail-copy" size="sm" :text="page.browser.selectedKey" :title="t('复制键名')" />
          <span v-if="info?.type" class="key-type" :class="`tone-${redisTypeTone(info.type)}`">
            {{ redisTypeLabel(info.type) }}
          </span>
          <span v-if="page.readOnly" class="readonly-badge">{{ t('只读') }}</span>
        </div>
        <div class="detail-actions">
          <AppButton icon size="sm" :title="t('刷新')" @click="page.browser.reloadSelection()">
            <AppIcon name="refresh" />
          </AppButton>
          <AppButton
            icon
            size="sm"
            :title="t('重命名')"
            :disabled="page.readOnly"
            @click="page.browser.openRenameDialog()"
          >
            <AppIcon name="edit" />
          </AppButton>
          <AppButton
            icon
            size="sm"
            :title="t('设置过期时间')"
            :disabled="page.readOnly"
            @click="page.browser.openTtlDialog()"
          >
            <AppIcon name="clock" />
          </AppButton>
          <AppButton
            icon
            size="sm"
            :title="t('移除过期时间')"
            :disabled="page.readOnly || !hasExpiry"
            @click="page.browser.persistKey()"
          >
            <AppIcon name="zap" />
          </AppButton>
          <AppButton
            icon
            size="sm"
            variant="danger"
            :title="t('删除键')"
            :disabled="page.readOnly"
            @click="page.browser.askDeleteKey()"
          >
            <AppIcon name="trash" />
          </AppButton>
        </div>
      </header>

      <div class="detail-meta">
        <span class="meta-chip">{{ t('过期时间') }}: {{ formatTtl(page.browser.liveTtl) }}</span>
        <span class="meta-chip">{{ t('编码') }}: {{ info?.encoding || '—' }}</span>
        <span class="meta-chip">{{ t('内存占用') }}: {{ formatBytes(info?.memory) }}</span>
        <span class="meta-chip">{{ t('长度') }}: {{ info?.length ?? 0 }}</span>
        <span v-if="page.browser.value?.truncated" class="meta-chip warning">{{ t('值过大，仅展示前 1 MB') }}</span>
      </div>

      <div class="detail-body">
        <div v-if="page.browser.valueLoading && !page.browser.value.items.length" class="detail-loading">
          {{ t('加载中…') }}
        </div>
        <StringValueEditor v-else-if="info?.type === 'string'" />
        <CollectionValueEditor v-else-if="info?.type" :type="info.type" />
        <div v-else class="detail-loading">{{ t('加载中…') }}</div>
      </div>
    </template>

    <ConfirmDialog
      :show="page.browser.confirmDeleteOpen"
      :title="t('删除键')"
      :message="t('确定删除键 {key}？该操作不可撤销。', { key: page.browser.pendingDeleteKey })"
      :confirm-text="t('删除')"
      danger
      @confirm="page.browser.confirmDeleteKey()"
      @close="page.browser.confirmDeleteOpen = false"
    />

    <div
      v-if="page.browser.renameOpen"
      v-modal-shell="{ onClose: () => (page.browser.renameOpen = false) }"
      class="redis-dialog-overlay"
    >
      <div class="redis-dialog">
        <header class="redis-dialog-header">
          <h3>{{ t('重命名键') }}</h3>
          <AppButton icon size="sm" :title="t('关闭')" @click="page.browser.renameOpen = false">
            <AppIcon name="close" />
          </AppButton>
        </header>
        <div class="redis-dialog-body">
          <div class="form-field">
            <span class="form-label">{{ t('新键名') }}</span>
            <AppInput v-model="page.browser.renameDraft" mono @keydown.enter="page.browser.submitRenameDialog()" />
          </div>
        </div>
        <footer class="redis-dialog-footer">
          <div class="footer-spacer" />
          <AppButton variant="secondary" @click="page.browser.renameOpen = false">{{ t('取消') }}</AppButton>
          <AppButton
            variant="primary"
            :disabled="!page.browser.renameDraft.trim()"
            @click="page.browser.submitRenameDialog()"
          >
            {{ t('确定') }}
          </AppButton>
        </footer>
      </div>
    </div>

    <div
      v-if="page.browser.ttlOpen"
      v-modal-shell="{ onClose: () => (page.browser.ttlOpen = false) }"
      class="redis-dialog-overlay"
    >
      <div class="redis-dialog">
        <header class="redis-dialog-header">
          <h3>{{ t('设置过期时间') }}</h3>
          <AppButton icon size="sm" :title="t('关闭')" @click="page.browser.ttlOpen = false">
            <AppIcon name="close" />
          </AppButton>
        </header>
        <div class="redis-dialog-body">
          <div class="form-field">
            <span class="form-label">{{ t('过期时间（秒）') }}</span>
            <AppInput
              v-model="page.browser.ttlDraft"
              type="number"
              min="1"
              mono
              :placeholder="t('留空或 0 表示永不过期')"
              @keydown.enter="page.browser.submitTtlDialog()"
            />
          </div>
          <div class="ttl-presets">
            <AppButton
              v-for="preset in TTL_PRESETS"
              :key="preset.value"
              size="sm"
              variant="ghost"
              @click="page.browser.ttlDraft = String(preset.value)"
            >
              {{ preset.label }}
            </AppButton>
          </div>
        </div>
        <footer class="redis-dialog-footer">
          <div class="footer-spacer" />
          <AppButton variant="secondary" @click="page.browser.ttlOpen = false">{{ t('取消') }}</AppButton>
          <AppButton variant="primary" @click="page.browser.submitTtlDialog()">{{ t('确定') }}</AppButton>
        </footer>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, inject } from 'vue'
import { t } from '@/i18n'
import { AppButton, AppIcon, AppInput, CopyButton } from '@/components'
import { REDIS_PAGE_KEY } from '../redisState'
import { formatBytes, formatTtl, redisTypeLabel, redisTypeTone } from '../redisFormat'
import StringValueEditor from './StringValueEditor.vue'
import CollectionValueEditor from './CollectionValueEditor.vue'
import ConfirmDialog from './ConfirmDialog.vue'

const TTL_PRESETS = [
  { value: 60, label: '1 min' },
  { value: 300, label: '5 min' },
  { value: 3600, label: '1 h' },
  { value: 86400, label: '1 d' }
]

const page: any = inject(REDIS_PAGE_KEY)

const info = computed(() => page.browser.keyInfo)
const hasExpiry = computed(() => typeof page.browser.liveTtl === 'number' && page.browser.liveTtl >= 0)
</script>
