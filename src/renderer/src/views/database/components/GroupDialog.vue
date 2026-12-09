<template>
  <div
    v-if="showGroupDialog"
    v-modal-shell="{ onClose: closeGroupDialog, closeOnOutside: false }"
    class="dialog-overlay"
  >
    <div class="dialog">
      <div class="dialog-header">
        <h3>{{ editingGroup ? t('编辑分组') : t('新建分组') }}</h3>
        <AppButton icon size="sm" :title="t('关闭')" @click="closeGroupDialog">
          <AppIcon name="close" />
        </AppButton>
      </div>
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
    </div>
  </div>
</template>

<script setup lang="ts">
import { t } from '@/i18n'
import { inject } from 'vue'

import { AppIcon, AppButton, AppInput } from '@/components'
const databaseStore: any = inject('database')
const { closeGroupDialog, editingGroup, newGroupName, saveGroup, showGroupDialog } = databaseStore
</script>
