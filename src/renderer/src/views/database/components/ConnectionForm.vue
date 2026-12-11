<template>
  <div class="dialog dialog-conn-form">
    <div class="dialog-header">
      <h3>{{ t(title) }}</h3>
      <AppButton icon size="sm" :title="t('关闭')" @click="$emit('close')">
        <AppIcon name="close" />
      </AppButton>
    </div>
    <div class="conn-form-tabs">
      <button
        v-for="tab in tabs"
        :key="tab.id"
        type="button"
        :class="['conn-form-tab', { active: activeTab === tab.id }]"
        @click="activeTab = tab.id"
      >
        {{ t(tab.label) }}
      </button>
    </div>
    <div class="dialog-content conn-form-body">
      <ConnBasicTab
        v-if="activeTab === 'info'"
        v-model="connection"
        v-model:url-text="urlText"
        v-model:url-error="urlError"
        v-model:show-password="showPassword"
        :groups="groups"
        @change-engine="$emit('change-engine')"
        @open-advanced="activeTab = 'advanced'"
      />
      <ConnTlsTab v-else-if="activeTab === 'tls'" v-model="connection" />
      <ConnTunnelTab v-else-if="activeTab === 'tunnel'" v-model="connection" />
      <ConnAdvancedTab v-else v-model="connection" />
    </div>
    <div v-if="mode === 'create'" class="dialog-footer conn-form-footer">
      <AppButton class="conn-back" :disabled="busy" @click="$emit('back')">
        <AppIcon name="arrow-left" />
        <span>{{ t('上一步') }}</span>
      </AppButton>
      <div class="conn-footer-actions">
        <AppButton disabled :title="t('连接后可选择显示的数据库')">
          {{ t('选择显示数据库') }}
        </AppButton>
        <AppButton :disabled="busy" @click="$emit('test')">
          {{ busy ? t('测试中...') : t('测试') }}
        </AppButton>
        <AppButton variant="primary" :disabled="busy" @click="$emit('submit')">{{ t('保存并连接') }}</AppButton>
      </div>
    </div>
    <div v-else class="dialog-footer">
      <div class="dialog-footer-left">
        <AppButton :disabled="busy" @click="$emit('test')">
          {{ busy ? t('测试中...') : t('测试连接') }}
        </AppButton>
      </div>
      <div class="dialog-footer-right">
        <AppButton :disabled="busy" @click="$emit('close')">{{ t('取消') }}</AppButton>
        <AppButton variant="primary" :disabled="busy" @click="$emit('submit')">{{ t('保存') }}</AppButton>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { t } from '@/i18n'
import { ENGINE_INFO } from '@shared/databaseEngines'

import { AppIcon, AppButton } from '@/components'
import ConnBasicTab from './ConnBasicTab.vue'
import ConnTlsTab from './ConnTlsTab.vue'
import ConnTunnelTab from './ConnTunnelTab.vue'
import ConnAdvancedTab from './ConnAdvancedTab.vue'

defineProps({
  title: { type: String, required: true },
  mode: { type: String, default: 'create' },
  busy: { type: Boolean, default: false },
  groups: { type: Array as any, default: () => [] }
})

defineEmits(['close', 'back', 'change-engine', 'test', 'submit'])

const connection = defineModel<Record<string, any>>({ type: Object as any, required: true })

const activeTab = ref('info')
const showPassword = ref(false)
const urlText = ref('')
const urlError = ref(false)

const engineInfo = computed(() => ENGINE_INFO[connection.value.engine] || ENGINE_INFO.mysql)
const isSqlite = computed(() => engineInfo.value.fileBased === true)
const isJdbc = computed(() => connection.value.engine === 'jdbc')

const tabs = computed(() => [
  { id: 'info', label: '连接信息' },
  ...(isSqlite.value || isJdbc.value
    ? []
    : [
        { id: 'tls', label: 'TLS/SSL' },
        { id: 'tunnel', label: '隧道/代理' }
      ]),
  { id: 'advanced', label: '高级' }
])

watch([isSqlite, isJdbc], ([fileBased, jdbc]) => {
  if ((fileBased || jdbc) && (activeTab.value === 'tls' || activeTab.value === 'tunnel')) activeTab.value = 'info'
})
</script>
