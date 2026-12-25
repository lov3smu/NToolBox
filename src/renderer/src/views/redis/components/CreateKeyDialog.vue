<template>
  <div
    v-if="page.browser.showCreateKey"
    v-modal-shell="{ onClose: () => (page.browser.showCreateKey = false), closeOnOutside: false }"
    class="redis-dialog-overlay"
  >
    <div class="redis-dialog">
      <header class="redis-dialog-header">
        <h3>{{ t('新建键') }}</h3>
        <AppButton icon size="sm" :title="t('关闭')" @click="page.browser.showCreateKey = false">
          <AppIcon name="close" />
        </AppButton>
      </header>
      <div class="redis-dialog-body">
        <div class="form-grid">
          <div class="form-field">
            <span class="form-label">{{ t('键名') }}</span>
            <AppInput v-model="page.browser.newKeyDraft.key" mono :placeholder="t('例如 user:1')" />
          </div>
          <div class="form-field">
            <span class="form-label">{{ t('类型') }}</span>
            <AppSelect
              :model-value="page.browser.newKeyDraft.type"
              :options="typeOptions"
              @update:model-value="page.browser.newKeyDraft.type = $event"
            />
          </div>
          <div v-if="page.browser.newKeyDraft.type === 'hash'" class="form-field">
            <span class="form-label">{{ t('字段名') }}</span>
            <AppInput v-model="page.browser.newKeyDraft.field" mono />
          </div>
          <div v-if="page.browser.newKeyDraft.type === 'zset'" class="form-field">
            <span class="form-label">{{ t('分数') }}</span>
            <AppInput v-model="page.browser.newKeyDraft.score" mono type="number" />
          </div>
        </div>
        <div class="form-field value-field">
          <span class="form-label">{{ t('值') }}</span>
          <AppTextarea v-model="page.browser.newKeyDraft.value" mono auto-grow :placeholder="t('初始值')" />
        </div>
      </div>
      <footer class="redis-dialog-footer">
        <div class="footer-spacer" />
        <AppButton variant="secondary" @click="page.browser.showCreateKey = false">{{ t('取消') }}</AppButton>
        <AppButton variant="primary" @click="page.browser.submitCreateKey()">{{ t('创建') }}</AppButton>
      </footer>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, inject } from 'vue'
import { t } from '@/i18n'
import { AppButton, AppIcon, AppInput, AppSelect, AppTextarea } from '@/components'
import { REDIS_KEY_TYPES } from '@shared/redisClient'
import { REDIS_PAGE_KEY } from '../redisState'
import { redisTypeLabel } from '../redisFormat'

const page: any = inject(REDIS_PAGE_KEY)

const typeOptions = computed(() => REDIS_KEY_TYPES.map((type) => ({ value: type, label: redisTypeLabel(type) })))
</script>
