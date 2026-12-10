<template>
  <div class="conn-tab-panel">
    <ConnField label="SSH 隧道">
      <div class="conn-field-stack">
        <label class="checkbox-label-inline">
          <AppCheckbox v-model="connection.ssh.enabled" />
          <span>{{ t('启用') }}</span>
        </label>
        <p class="conn-field-hint">{{ t('通过跳板机转发连接，使用系统 OpenSSH 客户端与密钥登录') }}</p>
      </div>
    </ConnField>
    <template v-if="connection.ssh.enabled">
      <ConnField label="跳板机地址">
        <AppInput v-model="connection.ssh.host" type="text" class="input-field-inline" placeholder="ssh.example.com" />
      </ConnField>
      <ConnField label="SSH 端口">
        <AppInput v-model.number="connection.ssh.port" type="number" class="input-field-inline conn-number" />
      </ConnField>
      <ConnField label="SSH 用户名">
        <AppInput v-model="connection.ssh.user" type="text" class="input-field-inline" placeholder="root" />
      </ConnField>
      <ConnField label="私钥路径">
        <AppInput
          v-model="connection.ssh.keyPath"
          type="text"
          class="input-field-inline"
          :placeholder="t('留空使用默认密钥或 ssh-agent')"
        />
      </ConnField>
    </template>
  </div>
</template>

<script setup lang="ts">
import { t } from '@/i18n'
import { AppInput, AppCheckbox } from '@/components'
import ConnField from './ConnField.vue'

const connection = defineModel<Record<string, any>>({ type: Object as any, required: true })
</script>
