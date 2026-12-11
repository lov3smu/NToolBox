<template>
  <div class="conn-tab-panel">
    <template v-if="!isSqlite">
      <ConnField label="保持连接间隔（秒）">
        <div class="conn-timeout-row">
          <label class="checkbox-label-inline">
            <AppCheckbox v-model="connection.enableKeepAlive" />
            <span>{{ t('启用') }}</span>
          </label>
          <AppInput
            v-model="connection.keepAliveInterval"
            type="number"
            class="input-field-inline conn-number"
            :disabled="!connection.enableKeepAlive"
          />
        </div>
      </ConnField>
      <ConnField label="连接超时（秒）">
        <div class="conn-timeout-row">
          <label class="checkbox-label-inline">
            <AppCheckbox v-model="connection.enableConnectTimeout" />
            <span>{{ t('启用') }}</span>
          </label>
          <AppInput
            v-model="connection.connectTimeout"
            type="number"
            class="input-field-inline conn-number"
            :disabled="!connection.enableConnectTimeout"
          />
        </div>
      </ConnField>
      <ConnField v-if="!isJdbc" label="读取超时（秒）">
        <div class="conn-timeout-row">
          <label class="checkbox-label-inline">
            <AppCheckbox v-model="connection.enableReadTimeout" />
            <span>{{ t('启用') }}</span>
          </label>
          <AppInput
            v-model="connection.readTimeout"
            type="number"
            class="input-field-inline conn-number"
            :disabled="!connection.enableReadTimeout"
          />
        </div>
      </ConnField>
      <ConnField v-if="!isJdbc" label="写入超时（秒）">
        <div class="conn-timeout-row">
          <label class="checkbox-label-inline">
            <AppCheckbox v-model="connection.enableWriteTimeout" />
            <span>{{ t('启用') }}</span>
          </label>
          <AppInput
            v-model="connection.writeTimeout"
            type="number"
            class="input-field-inline conn-number"
            :disabled="!connection.enableWriteTimeout"
          />
        </div>
      </ConnField>
    </template>
    <ConnField label="自动连接">
      <label class="checkbox-label-inline">
        <AppCheckbox v-model="connection.autoConnect" />
        <span>{{ t('启动时自动连接') }}</span>
      </label>
    </ConnField>
    <ConnField label="只读连接" start>
      <div class="conn-field-stack">
        <label class="checkbox-label-inline">
          <AppCheckbox v-model="connection.readOnly" />
          <span>{{ t('启用') }}</span>
        </label>
        <p class="conn-field-hint">{{ t('只读连接禁止执行写入与结构变更，查询与状态面板不受影响') }}</p>
      </div>
    </ConnField>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { t } from '@/i18n'
import { ENGINE_INFO } from '@shared/databaseEngines'
import { AppInput, AppCheckbox } from '@/components'
import ConnField from './ConnField.vue'

const connection = defineModel<Record<string, any>>({ type: Object as any, required: true })

const isSqlite = computed(() => ENGINE_INFO[connection.value.engine]?.fileBased === true)
const isJdbc = computed(() => connection.value.engine === 'jdbc')
</script>
