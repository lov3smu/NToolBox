<template>
  <section class="panel">
    <div class="panel-header">
      <span class="panel-title">{{ t('HTTP 请求头检查') }}</span>
      <span class="panel-hint">{{ t('发起 HEAD 或 GET 请求，查看响应头、重定向与常见安全响应头') }}</span>
    </div>
    <div class="panel-body devt-stack">
      <div class="sys-ssl-form">
        <label class="sys-field sys-field-url">
          <span class="field-label">{{ t('请求 URL') }}</span>
          <AppInput
            v-model="url"
            type="text"
            :placeholder="t('例如 https://example.com')"
            spellcheck="false"
            @keyup.enter="check"
          />
        </label>
        <label class="sys-field sys-field-method">
          <span class="field-label">{{ t('请求方法') }}</span>
          <AppSelect v-model="method" :options="methodOptions" block />
        </label>
        <label class="sys-field sys-field-timeout">
          <span class="field-label">{{ t('超时（毫秒）') }}</span>
          <AppInput v-model.number="timeoutMs" type="number" min="1000" max="15000" step="1000" />
        </label>
        <AppButton variant="primary" :disabled="loading" @click="check">
          {{ loading ? t('检查中…') : t('检查请求头') }}
        </AppButton>
      </div>

      <div v-if="error" class="devt-error">{{ error }}</div>
      <EmptyState v-else-if="loading" size="sm" :description="t('正在请求目标地址…')" />
      <div v-else-if="result" class="sys-cert">
        <div class="sys-cert-head">
          <span class="sys-status" :class="`is-${statusTone}`">
            {{ t('HTTP {p0}', { p0: result.status }) }}
          </span>
          <span class="sys-cert-host" :title="result.url">{{ result.url }}</span>
          <span class="devt-spacer" />
          <CopyButton
            :text="headersText"
            :label="t('复制响应头')"
            :success-message="t('已复制响应头')"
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
        <div class="sys-sec-headers">
          <div class="sys-sec-title">{{ t('安全响应头') }}</div>
          <div class="sys-sec-list">
            <span
              v-for="item in securityHeaders"
              :key="item.name"
              class="sys-sec-item"
              :class="{ 'is-missing': !item.present }"
            >
              {{ item.name }}
            </span>
          </div>
          <div class="sys-note">{{ t('常见安全响应头；灰色表示未返回') }}</div>
        </div>
        <div v-if="result.headers.length" class="sys-table-wrap sys-table-wrap-inline">
          <table class="sys-table sys-headers-table">
            <thead>
              <tr>
                <th>{{ t('响应头（{p0}）', { p0: result.headers.length }) }}</th>
                <th>{{ t('值') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(header, index) in result.headers" :key="`${header.name}-${index}`">
                <td class="sys-header-name">{{ header.name }}</td>
                <td class="sys-header-value">{{ header.value }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div v-else class="sys-empty-inline">{{ t('未返回响应头') }}</div>
        <div v-if="result.headersTruncated" class="sys-note">
          {{ t('响应头过多，仅展示前 {p0} 项', { p0: HEADER_CHECK_HEADER_LIMIT }) }}
        </div>
      </div>
      <EmptyState v-else size="sm" :description="t('尚未检查请求头')" />
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { AppButton, AppInput, AppSelect, CopyButton, EmptyState } from '@/components'
import { useToast } from '@/composables'
import { systemHeaderCheck } from '@/ipc'
import {
  HEADER_CHECK_DEFAULT_TIMEOUT,
  HEADER_CHECK_HEADER_LIMIT,
  HEADER_CHECK_METHODS,
  HEADER_CHECK_SECURITY_HEADERS,
  normalizeHeaderCheckTarget
} from '@shared/systemTools'
import { t } from '@/i18n'

const { showError } = useToast()

const url = ref('')
const method = ref('HEAD')
const timeoutMs = ref(HEADER_CHECK_DEFAULT_TIMEOUT)
const loading = ref(false)
const error = ref('')
const result = ref<any>(null)

const methodOptions = HEADER_CHECK_METHODS.map((value) => ({ value, label: value }))

const statusTone = computed(() => {
  const status = result.value?.status ?? 0
  if (status >= 500) return 'danger'
  if (status >= 400) return 'warning'
  return 'success'
})

const resultRows = computed<any[]>(() => {
  const data = result.value
  if (!data) return []
  return [
    { label: t('状态文本'), value: data.statusText },
    { label: t('重定向'), value: data.redirected ? t('重定向 {p0} 次', { p0: data.redirects }) : t('未重定向') },
    { label: t('耗时'), value: t('耗时 {p0} 毫秒', { p0: data.duration }) }
  ]
})

const securityHeaders = computed(() => {
  const names = new Set(result.value?.headers?.map((header) => header.name) ?? [])
  return HEADER_CHECK_SECURITY_HEADERS.map((name) => ({ name, present: names.has(name) }))
})

const headersText = computed(() => {
  const data = result.value
  if (!data) return ''
  const lines = [`HTTP ${data.status}${data.statusText ? ` ${data.statusText}` : ''} ${data.url}`]
  for (const header of data.headers) lines.push(`${header.name}: ${header.value}`)
  return lines.join('\n')
})

function headerErrorText(code) {
  switch (code) {
    case 'invalid-target':
      return t('URL 格式无效')
    case 'timeout':
      return t('请求超时')
    case 'dns-not-found':
      return t('域名解析失败')
    case 'blocked-target':
      return t('目标地址位于本地或内网，已拒绝访问')
    case 'proxy-unsupported':
      return t('当前代理模式无法固定 DNS，请切换为直连')
    case 'connection-refused':
      return t('连接被拒绝')
    case 'connection-reset':
      return t('连接被重置')
    case 'certificate-invalid':
      return t('证书校验失败')
    case 'too-many-redirects':
      return t('重定向次数过多')
    case 'invalid-redirect':
      return t('重定向地址无效')
    default:
      return t('请求失败')
  }
}

async function check() {
  if (loading.value) return
  const target = normalizeHeaderCheckTarget({
    url: url.value,
    method: method.value,
    timeoutMs: Number(timeoutMs.value) || HEADER_CHECK_DEFAULT_TIMEOUT
  })
  if (!target) {
    showError(t('请输入有效的 http(s) 请求地址'))
    return
  }
  loading.value = true
  error.value = ''
  result.value = null
  try {
    const response = await systemHeaderCheck(target)
    if (!response?.success) {
      error.value = headerErrorText(response?.error)
      showError(error.value)
      return
    }
    result.value = response
  } catch {
    error.value = t('请求失败')
    showError(error.value)
  } finally {
    loading.value = false
  }
}
</script>
