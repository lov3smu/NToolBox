<template>
  <div class="user-form">
    <div v-if="userDialog.form.mode === 'create'" class="user-form-grid">
      <label class="user-form-field">
        <span>{{ t('用户名') }}</span>
        <AppInput v-model="userDialog.form.user" type="text" :placeholder="t('如 app_user')" />
      </label>
      <label class="user-form-field">
        <span>{{ t('主机') }}</span>
        <AppInput v-model="userDialog.form.host" type="text" placeholder="%" />
      </label>
      <label class="user-form-field">
        <span>{{ t('密码') }}</span>
        <AppInput v-model="userDialog.form.password" type="password" autocomplete="new-password" />
      </label>
    </div>

    <div v-else-if="userDialog.form.mode === 'password'" class="user-form-grid">
      <label class="user-form-field">
        <span>{{ t('新密码') }}</span>
        <AppInput v-model="userDialog.form.password" type="password" autocomplete="new-password" />
      </label>
    </div>

    <div v-else class="user-form-grant">
      <div class="user-form-grid">
        <label class="user-form-field">
          <span>{{ t('范围') }}</span>
          <AppSelect
            v-model="userDialog.form.scope"
            block
            :options="[
              { value: 'global', label: t('全局 (*.*)') },
              { value: 'database', label: t('数据库 (db.*)') },
              { value: 'table', label: t('表 (db.table)') }
            ]"
          />
        </label>
        <label v-if="userDialog.form.scope !== 'global'" class="user-form-field">
          <span>{{ t('数据库') }}</span>
          <AppAutocomplete v-model="userDialog.form.database" :options="databases" :placeholder="t('数据库名')" />
        </label>
        <label v-if="userDialog.form.scope === 'table'" class="user-form-field">
          <span>{{ t('表') }}</span>
          <AppInput v-model="userDialog.form.table" type="text" :placeholder="t('表名')" />
        </label>
      </div>
      <div class="user-privilege-grid">
        <button
          v-for="privilege in privileges"
          :key="privilege"
          :class="['privilege-chip', { active: hasPrivilege(privilege) }]"
          @click="toggleUserPrivilege(privilege)"
        >
          {{ privilege }}
        </button>
      </div>
    </div>

    <div class="user-form-actions">
      <template v-if="userDialog.form.mode === 'grant'">
        <AppButton variant="primary" size="sm" :disabled="userDialog.actionLoading" @click="submitUserForm('grant')">
          {{ t('授予') }}
        </AppButton>
        <AppButton size="sm" :disabled="userDialog.actionLoading" @click="submitUserForm('revoke')">
          {{ t('撤销') }}
        </AppButton>
      </template>
      <AppButton v-else variant="primary" size="sm" :disabled="userDialog.actionLoading" @click="submitUserForm()">
        {{ userDialog.form.mode === 'create' ? t('创建') : t('保存') }}
      </AppButton>
      <AppButton size="sm" :disabled="userDialog.actionLoading" @click="closeUserForm">
        {{ t('取消') }}
      </AppButton>
    </div>
  </div>
</template>

<script setup lang="ts">
import { inject } from 'vue'
import { t } from '@/i18n'

import { AppAutocomplete, AppButton, AppInput, AppSelect } from '@/components'

const databaseStore: any = inject('database')
const { userDialog, databases, toggleUserPrivilege, submitUserForm, closeUserForm } = databaseStore

const privileges = [
  'ALL PRIVILEGES',
  'SELECT',
  'INSERT',
  'UPDATE',
  'DELETE',
  'CREATE',
  'DROP',
  'ALTER',
  'INDEX',
  'CREATE VIEW',
  'SHOW VIEW',
  'TRIGGER',
  'EXECUTE',
  'REFERENCES',
  'CREATE ROUTINE',
  'ALTER ROUTINE'
]

function hasPrivilege(privilege) {
  return userDialog.value.form.privileges.includes(privilege)
}
</script>
