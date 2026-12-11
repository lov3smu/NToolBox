<template>
  <DialogShell :show="userDialog.show" dialog-class="user-dialog" size="wide" @close="closeUserDialog">
    <template #header>
      <h3>
        {{ t('数据库用户 ·') }}
        <span class="user-connection">{{ userDialog.connectionName }}</span>
      </h3>
    </template>
    <template #header-actions>
      <div class="dialog-header-actions">
        <span v-if="userDialog.loading" class="user-hint">{{ t('刷新中…') }}</span>
        <AppButton size="sm" :disabled="userDialog.loading" @click="loadUsers">
          {{ t('刷新') }}
        </AppButton>
        <AppButton variant="primary" size="sm" :disabled="userDialog.actionLoading" @click="openUserForm('create')">
          {{ t('新建用户') }}
        </AppButton>
      </div>
    </template>

    <div class="dialog-content user-dialog-content">
      <div class="user-session">
        <span class="user-session-label">{{ t('当前会话') }}</span>
        <span class="user-session-value">{{ userDialog.sessionUser || '-' }}</span>
        <span class="user-session-label">{{ t('认证用户') }}</span>
        <span class="user-session-value">{{ userDialog.currentUser || '-' }}</span>
      </div>
      <div v-if="userDialog.error" class="dialog-alert error">{{ userDialog.error }}</div>
      <div class="user-dialog-body">
        <div class="user-pane">
          <AppInput
            v-model="userDialog.keyword"
            type="text"
            class="user-search"
            :placeholder="t('筛选用户名或主机')"
            autofocus
          />
          <div v-if="userDialog.loading" class="user-list-empty">{{ t('加载中...') }}</div>
          <EmptyState
            v-else-if="filteredUsers.length === 0"
            size="xs"
            :title="userDialog.keyword ? t('没有匹配的用户') : t('暂无用户')"
          />
          <div v-else class="user-list">
            <button
              v-for="user in filteredUsers"
              :key="`${user.user}@${user.host}`"
              :class="['user-row', 'user-row-button', { active: isSelected(user) }]"
              @click="selectUser(user)"
            >
              <span class="user-col-name" :title="user.user">{{ user.user || t('(匿名)') }}</span>
              <span class="user-col-host" :title="user.host">{{ user.host || '-' }}</span>
              <span v-if="isSelf(user)" class="user-self-badge">{{ t('当前') }}</span>
            </button>
          </div>
        </div>

        <div class="user-detail">
          <div v-if="!userDialog.selected" class="user-detail-empty">
            <EmptyState size="xs" :title="t('选择左侧用户查看权限并编辑')" />
          </div>
          <template v-else>
            <div class="user-detail-header">
              <div class="user-detail-title" :title="accountLabel">{{ accountLabel }}</div>
              <div class="user-detail-actions">
                <AppButton size="xs" :disabled="userDialog.actionLoading" @click="openUserForm('grant')">
                  {{ t('授权') }}
                </AppButton>
                <AppButton size="xs" :disabled="userDialog.actionLoading" @click="openUserForm('password')">
                  {{ t('修改密码') }}
                </AppButton>
                <AppButton size="xs" :disabled="userDialog.actionLoading" @click="copyUserAccount(userDialog.selected)">
                  {{ t('复制账户') }}
                </AppButton>
                <AppButton size="xs" variant="danger" :disabled="userDialog.actionLoading" @click="deleteSelectedUser">
                  {{ t('删除') }}
                </AppButton>
              </div>
            </div>

            <UserFormPanel v-if="userDialog.form.mode" />

            <div class="user-grants">
              <div class="user-grants-title">{{ t('权限（SHOW GRANTS）') }}</div>
              <div v-if="userDialog.grantsLoading" class="user-list-empty">{{ t('加载中...') }}</div>
              <div v-else-if="userDialog.grantsError" class="dialog-alert error">{{ userDialog.grantsError }}</div>
              <EmptyState v-else-if="userDialog.grants.length === 0" size="xs" :title="t('没有查询到权限')" />
              <code v-for="(grant, index) in userDialog.grants" :key="index" class="user-grant-line">
                {{ grant }}
              </code>
            </div>
          </template>
        </div>
      </div>
    </div>
    <div class="dialog-footer">
      <span class="dialog-footer-hint">
        {{ t('共') }} {{ userDialog.users.length }} {{ t('个用户') }}
        <span v-if="userDialog.source === 'information_schema'">
          {{ t('· 数据来自 information_schema（缺少 mysql.user 读取权限）') }}
        </span>
      </span>
      <AppButton variant="primary" @click="closeUserDialog">{{ t('关闭') }}</AppButton>
    </div>
  </DialogShell>
</template>

<script setup lang="ts">
import DialogShell from './DialogShell.vue'
import UserFormPanel from './UserFormPanel.vue'
import { t } from '@/i18n'
import { computed, inject } from 'vue'

import { AppButton, AppInput, EmptyState } from '@/components'
const databaseStore: any = inject('database')
const { userDialog, closeUserDialog, copyUserAccount, loadUsers, selectUser, openUserForm, deleteSelectedUser } =
  databaseStore

const filteredUsers = computed(() => {
  const keyword = userDialog.value.keyword.trim().toLowerCase()
  if (!keyword) return userDialog.value.users
  return userDialog.value.users.filter(
    (user) =>
      String(user.user || '')
        .toLowerCase()
        .includes(keyword) ||
      String(user.host || '')
        .toLowerCase()
        .includes(keyword)
  )
})

const accountLabel = computed(() => {
  const user = userDialog.value.selected
  return user ? `'${user.user}'@'${user.host}'` : ''
})

function isSelected(user) {
  const selected = userDialog.value.selected
  return Boolean(selected && selected.user === user.user && selected.host === user.host)
}

function isSelf(user) {
  return userDialog.value.currentUser === `${user.user}@${user.host}`
}
</script>
