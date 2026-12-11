<template>
  <DialogShell :show="showGroupDialog" @close="closeGroupDialog">
    <template #header>
      <h3>{{ editingGroup ? t('编辑分组') : t('新建分组') }}</h3>
    </template>

    <div class="dialog-content">
      <div class="form-group">
        <label>{{ t('分组名称') }}</label>
        <AppInput v-model="newGroupName" type="text" :placeholder="t('分组名称')" />
      </div>
    </div>
    <div class="dialog-footer">
      <AppButton @click="closeGroupDialog">{{ t('取消') }}</AppButton>
      <AppButton variant="primary" @click="saveGroup">{{ t('保存') }}</AppButton>
    </div>
  </DialogShell>
</template>

<script setup lang="ts">
import DialogShell from './DialogShell.vue'
import { t } from '@/i18n'
import { inject } from 'vue'

import { AppButton, AppInput } from '@/components'
const databaseStore: any = inject('database')
const { closeGroupDialog, editingGroup, newGroupName, saveGroup, showGroupDialog } = databaseStore
</script>
