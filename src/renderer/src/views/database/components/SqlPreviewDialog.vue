<template>
  <DialogShell
    :show="sqlPreviewDialog.show"
    :close-on-outside="true"
    overlay-class="sql-preview-overlay"
    dialog-class="sql-preview-dialog"
    size="wide"
    @close="closeSqlPreview"
  >
    <template #header>
      <h3>{{ sqlPreviewDialog.title }}</h3>
    </template>

    <div class="dialog-content">
      <SqlHighlight class="sql-preview-block" :code="sqlPreviewDialog.sql" />
    </div>
    <div class="dialog-footer">
      <AppButton @click="copySql(sqlPreviewDialog.sql)">{{ t('复制 SQL') }}</AppButton>
      <AppButton variant="primary" @click="closeSqlPreview">{{ t('关闭') }}</AppButton>
    </div>
  </DialogShell>
</template>

<script setup lang="ts">
import DialogShell from './DialogShell.vue'
import { t } from '@/i18n'
import { inject } from 'vue'
import SqlHighlight from './SqlHighlight/SqlHighlight.vue'

import { AppButton } from '@/components'
const databaseStore: any = inject('database')
const { closeSqlPreview, copySql, sqlPreviewDialog } = databaseStore
</script>
