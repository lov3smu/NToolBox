<template>
  <DialogShell :show="showManageDialog" :close-on-outside="true" size="large" @close="closeManageDialog">
    <template #header>
      <h3>{{ t('连接管理') }}</h3>
    </template>

    <div class="dialog-content manage-content">
      <div class="manage-list">
        <div class="manage-header">
          <span>{{ t('分组管理') }}</span>
          <AppButton variant="primary" size="sm" @click="openNewGroupDialog">{{ t('新建分组') }}</AppButton>
        </div>
        <div class="manage-groups">
          <div v-for="group in connectionGroups" :key="group.name" class="manage-group-item">
            <span>{{ group.name }} ({{ group.connections.length }}{{ t('个连接)') }}</span>
            <div class="manage-group-actions">
              <AppButton icon size="sm" :title="t('编辑')" @click="editGroup(group)">
                <AppIcon name="edit" />
              </AppButton>
              <AppButton icon variant="danger" size="sm" :title="t('删除')" @click="deleteGroup(group.name)">
                <AppIcon name="trash" />
              </AppButton>
            </div>
          </div>
          <EmptyState v-if="connectionGroups.length === 0" size="xs" :title="t('暂无分组')" />
        </div>
      </div>
    </div>
  </DialogShell>
</template>

<script setup lang="ts">
import DialogShell from './DialogShell.vue'
import { t } from '@/i18n'
import { inject } from 'vue'

import { AppIcon, AppButton, EmptyState } from '@/components'
const databaseStore: any = inject('database')
const { closeManageDialog, connectionGroups, deleteGroup, editGroup, openNewGroupDialog, showManageDialog } =
  databaseStore
</script>
