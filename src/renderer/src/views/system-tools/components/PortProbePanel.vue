<template>
  <section class="panel">
    <div class="panel-header">
      <span class="panel-title">{{ t('远程端口探测') }}</span>
      <span class="panel-hint">{{ t('测试远程主机 TCP 端口是否可达并记录连接延迟') }}</span>
    </div>
    <div class="panel-body devt-stack">
      <div class="sys-ssl-form">
        <label class="sys-field sys-field-host">
          <span class="field-label">{{ t('主机地址') }}</span>
          <AppInput
            v-model="host"
            type="text"
            :placeholder="t('例如 example.com 或 192.168.1.10')"
            spellcheck="false"
            @keyup.enter="probe"
          />
        </label>
        <label class="sys-field sys-field-port">
          <span class="field-label">{{ t('端口') }}</span>
          <AppInput v-model.number="port" type="number" min="1" max="65535" />
        </label>
        <label class="sys-field sys-field-timeout">
          <span class="field-label">{{ t('超时（毫秒）') }}</span>
          <AppInput v-model.number="timeoutMs" type="number" min="500" max="15000" step="500" />
        </label>
        <AppButton variant="primary" :disabled="loading" @click="probe">
          {{ loading ? t('探测中…') : t('探测端口') }}
        </AppButton>
      </div>

      <div v-if="error" class="devt-error">{{ error }}</div>
      <EmptyState v-else-if="loading" size="sm" :description="t('正在探测端口连通性…')" />
      <div v-else-if="result" class="sys-cert">
        <div class="sys-cert-head">
          <span class="sys-status" :class="result.reachable ? 'is-success' : 'is-danger'">
            {{ result.reachable ? t('端口可达') : t('端口不可达') }}
          </span>
          <span class="sys-cert-host">{{ result.host }}:{{ result.port }}</span>
          <span class="devt-spacer" />
          <CopyButton
            :text="resultText"
            :label="t('复制结果')"
            :success-message="t('已复制探测结果')"
            variant="secondary"
            size="sm"
          />
        </div>
        <div class="sys-cert-grid">
          <div v-for="row in resultRows" :key="row.label" class="sys-cert-row">
            <span class="sys-cert-label">{{ row.label }}</span>
            <span class="sys-cert-value" :class="{ 'is-mono': row.mono }">{{ row.value || '—' }}</span>
          </div>
        </div>
      </div>
      <EmptyState v-else size="sm" :description="t('尚未探测端口')" />
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { AppButton, AppInput, CopyButton, EmptyState } from '@/components'
import { useToast } from '@/composables'
import { systemPortProbe } from '@/ipc'
import { PORT_PROBE_DEFAULT_TIMEOUT, normalizePortProbeTarget } from '@shared/systemTools'
import { t } from '@/i18n'

const { showError } = useToast()

const host = ref('')
const port = ref(443)
const timeoutMs = ref(PORT_PROBE_DEFAULT_TIMEOUT)
const loading = ref(false)
const error = ref('')
const result = ref<any>(null)

const resultRows = computed(() => {
  const data = result.value
  if (!data) return []
  const rows: any[] = [
    {
      label: t('探测结果'),
      value: data.reachable ? t('端口可达') : t('端口不可达')
    },
    { label: t('解析地址'), value: data.address, mono: true },
    {
      label: t('连接延迟'),
      value: data.latencyMs === null ? '—' : t('耗时 {p0} 毫秒', { p0: data.latencyMs })
    }
  ]
  if (!data.reachable) rows.push({ label: t('原因'), value: portErrorText(data.error) })
  return rows
})

const resultText = computed(() => {
  const data = result.value
  if (!data) return ''
  const lines = [`${data.host}:${data.port} ${data.reachable ? t('端口可达') : t('端口不可达')}`]
  for (const row of resultRows.value) lines.push(`${row.label}: ${row.value || '—'}`)
  return lines.join('\n')
})

function portErrorText(code) {
  switch (code) {
    case 'invalid-target':
      return t('主机地址或端口无效')
    case 'timeout':
      return t('连接超时')
    case 'connection-refused':
      return t('连接被拒绝')
    case 'dns-not-found':
      return t('域名解析失败')
    case 'host-unreachable':
      return t('主机不可达')
    case 'network-unreachable':
      return t('网络不可达')
    case 'connection-reset':
      return t('连接被重置')
    case 'connect-failed':
      return t('连接失败')
    case 'blocked-target':
      return t('目标地址位于本地或内网，已拒绝探测')
    case 'dns-failed':
    case 'request-failed':
      return t('域名解析失败')
    default:
      return t('连接失败')
  }
}

async function probe() {
  if (loading.value) return
  const target = normalizePortProbeTarget({
    host: host.value,
    port: Number(port.value),
    timeoutMs: Number(timeoutMs.value) || PORT_PROBE_DEFAULT_TIMEOUT
  })
  if (!target) {
    showError(t('请输入有效的主机地址与端口'))
    return
  }
  loading.value = true
  error.value = ''
  result.value = null
  try {
    const response = await systemPortProbe(target)
    if (!response?.success) {
      error.value = portErrorText(response?.error)
      showError(error.value)
      return
    }
    result.value = response
  } catch {
    error.value = t('连接失败')
    showError(error.value)
  } finally {
    loading.value = false
  }
}
</script>
