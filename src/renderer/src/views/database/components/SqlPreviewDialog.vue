<template>
  <div v-if="sqlPreviewDialog.show" v-modal-shell="closeSqlPreview" class="dialog-overlay sql-preview-overlay">
    <div class="dialog dialog-wide sql-preview-dialog">
      <div class="dialog-header">
        <h3>{{ sqlPreviewDialog.title }}</h3>
        <AppButton icon size="sm" :title="t('关闭')" @click="closeSqlPreview">
          <AppIcon name="close" />
        </AppButton>
      </div>
      <div class="dialog-content">
        <SqlHighlight class="sql-preview-block" :code="sqlPreviewDialog.sql" />
      </div>
      <div class="dialog-footer">
        <AppButton @click="copySql(sqlPreviewDialog.sql)">{{ t('复制 SQL') }}</AppButton>
        <AppButton variant="primary" @click="closeSqlPreview">{{ t('关闭') }}</AppButton>
      </div>
    </div>
  </div>
</template>

<script setup>
import { t } from '@/i18n'
import { inject } from 'vue'
import SqlHighlight from '@/components/SqlHighlight.vue'

import AppIcon from '@/components/AppIcon.vue'
import AppButton from '@/components/AppButton.vue'
const databaseStore = inject('database')
const { closeSqlPreview, copySql, sqlPreviewDialog } = databaseStore
</script>
