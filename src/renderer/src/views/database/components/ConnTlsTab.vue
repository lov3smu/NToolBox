<template>
  <div class="conn-tab-panel">
    <ConnField label="TLS/SSL">
      <div class="conn-field-stack">
        <label class="checkbox-label-inline">
          <AppCheckbox v-model="connection.ssl.enabled" />
          <span>{{ t('启用 SSL') }}</span>
        </label>
      </div>
    </ConnField>
    <template v-if="connection.ssl.enabled">
      <ConnField label="证书校验">
        <div class="conn-field-stack">
          <label class="checkbox-label-inline">
            <AppCheckbox v-model="connection.ssl.verify" />
            <span>{{ t('校验服务器证书') }}</span>
          </label>
          <p class="conn-field-hint">{{ t('关闭校验可连接自签名证书，但不再验证服务器身份') }}</p>
        </div>
      </ConnField>
      <ConnField label="CA 证书路径">
        <AppInput
          v-model="connection.ssl.caPath"
          type="text"
          class="input-field-inline"
          :placeholder="t('留空使用系统信任库')"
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
