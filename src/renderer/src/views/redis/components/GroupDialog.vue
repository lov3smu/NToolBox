<template>
  <div
    v-if="sidebar.groupDialog.show"
    v-modal-shell="{ onClose: sidebar.closeGroupDialog }"
    class="redis-dialog-overlay"
  >
    <div class="redis-dialog confirm-dialog">
      <header class="redis-dialog-header">
        <h3>{{ sidebar.groupDialogTitle }}</h3>
        <AppButton icon size="sm" :title="t('关闭')" @click="sidebar.closeGroupDialog()">
          <AppIcon name="close" />
        </AppButton>
      </header>
      <div class="redis-dialog-body">
        <div class="form-field">
          <span class="form-label">{{ t('分组名称') }}</span>
          <AppInput
            v-model="sidebar.groupDialog.name"
            :placeholder="t('例如 生产环境')"
            autofocus
            @keydown.enter.prevent="sidebar.confirmGroupDialog()"
          />
          <span v-if="sidebar.groupDialog.error" class="form-error">{{ sidebar.groupDialog.error }}</span>
        </div>
      </div>
      <footer class="redis-dialog-footer">
        <span class="footer-spacer" />
        <AppButton variant="secondary" @click="sidebar.closeGroupDialog()">{{ t('取消') }}</AppButton>
        <AppButton variant="primary" @click="sidebar.confirmGroupDialog()">{{ t('确定') }}</AppButton>
      </footer>
    </div>
  </div>
</template>

<script setup lang="ts">
import { inject } from 'vue'
import { t } from '@/i18n'
import { AppButton, AppIcon, AppInput } from '@/components'
import { REDIS_PAGE_KEY } from '../redisState'

const page: any = inject(REDIS_PAGE_KEY)
const sidebar = page.sidebar
</script>
