<template>
  <section class="panel">
    <div class="panel-header">
      <span class="panel-title">{{ t('DNS 记录查询') }}</span>
      <span class="panel-hint">{{ t('查询 A、AAAA、MX 等公网 DNS 记录，用于排查解析问题') }}</span>
    </div>
    <div class="panel-body devt-stack">
      <div class="sys-ssl-form">
        <label class="sys-field sys-field-host">
          <span class="field-label">{{ t('域名') }}</span>
          <AppInput
            v-model="host"
            type="text"
            :placeholder="t('例如 example.com')"
            spellcheck="false"
            @keyup.enter="query"
          />
        </label>
        <label class="sys-field sys-field-type">
          <span class="field-label">{{ t('记录类型') }}</span>
          <AppSelect v-model="recordType" :options="typeOptions" block />
        </label>
        <AppButton variant="primary" :disabled="loading" @click="query">
          {{ loading ? t('查询中…') : t('查询 DNS') }}
        </AppButton>
      </div>

      <div v-if="error" class="devt-error">{{ error }}</div>
      <EmptyState v-else-if="loading" size="sm" :description="t('正在查询 DNS 记录…')" />
      <div v-else-if="result" class="sys-cert">
        <div class="sys-cert-head">
          <span class="sys-status" :class="`is-${statusTone}`">{{ statusLabel }}</span>
          <span class="sys-cert-host">{{ result.type }} · {{ result.host }}</span>
          <span class="sys-duration">{{ t('耗时 {p0} 毫秒', { p0: result.duration }) }}</span>
          <span class="devt-spacer" />
          <CopyButton
            :text="recordsText"
            :label="t('复制记录')"
            :success-message="t('已复制 DNS 记录')"
            variant="secondary"
            size="sm"
          />
        </div>
        <div v-if="!result.records.length" class="sys-empty-inline">{{ t('未查询到记录') }}</div>
        <div v-else class="sys-table-wrap sys-table-wrap-inline">
          <table class="sys-table">
            <thead>
              <tr>
                <th>{{ t('记录值') }}</th>
                <th>TTL</th>
                <th>{{ t('优先级') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(record, index) in result.records" :key="`${record.value}-${index}`">
                <td class="sys-wrap">{{ record.value }}</td>
                <td>{{ record.ttl === null ? '—' : t('{p0} 秒', { p0: record.ttl }) }}</td>
                <td>{{ record.priority ?? '—' }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div v-if="result.truncated" class="sys-note">
          {{ t('记录过多，仅展示前 {p0} 条', { p0: DNS_RECORD_LIMIT }) }}
        </div>
      </div>
      <EmptyState v-else size="sm" :description="t('尚未查询 DNS')" />
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { AppButton, AppInput, AppSelect, CopyButton, EmptyState } from '@/components'
import { useToast } from '@/composables'
import { systemDnsLookup } from '@/ipc'
import { DNS_RECORD_LIMIT, DNS_RECORD_TYPES, normalizeDnsTarget } from '@shared/systemTools'
import { t } from '@/i18n'

const { showError } = useToast()

const host = ref('')
const recordType = ref('A')
const loading = ref(false)
const error = ref('')
const result = ref<any>(null)

const typeOptions = DNS_RECORD_TYPES.map((type) => ({ value: type, label: type }))

const statusLabel = computed(() => {
  if (!result.value) return ''
  return result.value.records.length ? t('已解析') : t('无记录')
})

const statusTone = computed(() => {
  if (!result.value) return 'success'
  if (!result.value.records.length) return 'warning'
  return 'success'
})

const recordsText = computed(() => {
  const data = result.value
  if (!data) return ''
  const lines = [`${data.type} ${data.host}`]
  for (const record of data.records) {
    const extra = []
    if (record.ttl !== null) extra.push(`TTL ${record.ttl}`)
    if (record.priority !== null) extra.push(`${t('优先级')} ${record.priority}`)
    lines.push(`${record.value}${extra.length ? ` (${extra.join(', ')})` : ''}`)
  }
  return lines.join('\n')
})

function dnsErrorText(code) {
  switch (code) {
    case 'invalid-target':
      return t('域名或记录类型无效')
    case 'dns-not-found':
      return t('域名解析失败')
    case 'no-records':
      return t('没有查询到对应类型的记录')
    case 'timeout':
      return t('DNS 查询超时')
    case 'dns-failed':
      return t('DNS 服务器返回失败')
    case 'dns-refused':
      return t('DNS 服务器拒绝请求')
    case 'blocked-target':
      return t('目标地址位于本地或内网，已拒绝查询')
    default:
      return t('DNS 查询失败')
  }
}

async function query() {
  if (loading.value) return
  const target = normalizeDnsTarget({ host: host.value, type: recordType.value })
  if (!target) {
    showError(t('请输入有效的域名'))
    return
  }
  loading.value = true
  error.value = ''
  result.value = null
  try {
    const response = await systemDnsLookup(target)
    if (!response?.success) {
      error.value = dnsErrorText(response?.error)
      showError(error.value)
      return
    }
    result.value = response
  } catch {
    error.value = t('DNS 查询失败')
    showError(error.value)
  } finally {
    loading.value = false
  }
}
</script>
