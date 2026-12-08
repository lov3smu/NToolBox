<template>
  <section class="mcp-out-panel">
    <header class="mcp-out-head">
      <div class="mcp-out-title">
        <strong>{{ t('MCP Server（对外提供工具）') }}</strong>
        <span class="mcp-out-tag" :class="{ running: status.running, failed: Boolean(status.error) }">
          {{ statusText }}
        </span>
      </div>
      <label class="mcp-out-toggle">
        <AppSwitch
          :model-value="enabled"
          :disabled="loading || saving"
          :aria-label="t('启用 MCP Server')"
          @update:model-value="toggleEnabled"
        />
        <span>{{ enabled ? t('启用') : t('停用') }}</span>
      </label>
    </header>

    <p class="mcp-out-hint">
      {{
        t(
          '启用后，本机 MCP 客户端可通过 HTTP 调用 NToolBox 的只读工具；服务仅监听 127.0.0.1，请求需携带访问令牌，数据库工具以只读模式打开已保存的连接。'
        )
      }}
    </p>

    <div class="mcp-out-row">
      <span class="mcp-out-label">{{ t('监听端口') }}</span>
      <AppInput
        v-model.number="port"
        type="number"
        class="mcp-out-port"
        :min="MCP_SERVER_MIN_PORT"
        :max="MCP_SERVER_MAX_PORT"
        :disabled="loading || saving"
      />
      <AppButton type="button" :disabled="loading || saving" @click="save">
        {{ saving ? t('应用中…') : t('保存并应用') }}
      </AppButton>
    </div>

    <p v-if="status.error" class="mcp-out-error">{{ status.error }}</p>

    <template v-if="status.running">
      <div class="mcp-out-row">
        <span class="mcp-out-label">{{ t('服务地址') }}</span>
        <code class="mcp-out-code">{{ status.url }}</code>
        <AppButton type="button" size="sm" @click="copy(status.url)">{{ t('复制') }}</AppButton>
      </div>
      <div class="mcp-out-row">
        <span class="mcp-out-label">{{ t('访问令牌') }}</span>
        <code class="mcp-out-code is-token">{{ status.token }}</code>
        <AppButton type="button" size="sm" @click="copy(status.token, { sensitive: true })">{{ t('复制') }}</AppButton>
      </div>

      <details class="mcp-out-config">
        <summary>{{ t('客户端配置') }}</summary>
        <pre class="mcp-out-json">{{ clientConfig }}</pre>
        <div class="mcp-out-config-actions">
          <AppButton type="button" size="sm" @click="copy(clientConfig, { sensitive: true })">{{
            t('复制配置')
          }}</AppButton>
        </div>
      </details>

      <details class="mcp-out-config">
        <summary>{{ t('可调用工具（{count}）', { count: status.tools.length }) }}</summary>
        <ul class="mcp-out-tools">
          <li v-for="name in status.tools" :key="name">
            <code>{{ name }}</code>
          </li>
        </ul>
      </details>
    </template>

    <p class="mcp-out-note">
      {{ t('令牌保存在数据目录（仅当前用户可读），不会写入 config.json 或配置导出文件。') }}
    </p>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { getConfig, mcpServerStatus, patchConfig } from '@/ipc'
import AppButton from '@/components/base/AppButton/AppButton.vue'
import AppInput from '@/components/base/AppInput/AppInput.vue'
import AppSwitch from '@/components/base/AppSwitch/AppSwitch.vue'
import { useToast } from '@/composables'
import { t } from '@/i18n'
import { copySensitiveToClipboard, copyToClipboard } from '@/utils/clipboard'
import {
  MCP_SERVER_DEFAULT_PORT,
  MCP_SERVER_MAX_PORT,
  MCP_SERVER_MIN_PORT,
  normalizeMcpServerConfig
} from '@shared/mcpServer'

const { showSuccess, showError } = useToast()

const loading = ref(true)
const saving = ref(false)
const enabled = ref(false)
const port = ref(MCP_SERVER_DEFAULT_PORT)
const status = ref({
  enabled: false,
  port: MCP_SERVER_DEFAULT_PORT,
  running: false,
  url: '',
  token: '',
  error: '',
  tools: []
})

const statusText = computed(() => {
  if (saving.value) return t('应用中…')
  if (!enabled.value) return t('未启用')
  if (status.value.running) return t('运行中')
  if (status.value.error) return t('启动失败')
  return t('未运行')
})

const clientConfig = computed(() => {
  const endpoint = status.value.url || `http://127.0.0.1:${port.value}/mcp`
  return JSON.stringify(
    {
      mcpServers: {
        ntoolbox: {
          url: endpoint,
          headers: { Authorization: `Bearer ${status.value.token || '<令牌>'}` }
        }
      }
    },
    null,
    2
  )
})

async function refreshStatus() {
  const result = await mcpServerStatus()
  if (result && typeof result === 'object') {
    status.value = {
      ...status.value,
      ...result,
      tools: Array.isArray(result.tools) ? result.tools : []
    }
  }
}

async function load() {
  loading.value = true
  try {
    const config = await getConfig()
    const settings = normalizeMcpServerConfig(config?.extensions?.mcp_server)
    enabled.value = settings.enabled
    port.value = settings.port
  } finally {
    loading.value = false
  }
  await refreshStatus()
}

async function waitForStatus(expected) {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    await refreshStatus()
    if (expected()) return
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
}

async function save() {
  if (saving.value) return
  const nextPort = Math.floor(Number(port.value))
  if (!Number.isFinite(nextPort) || nextPort < MCP_SERVER_MIN_PORT || nextPort > MCP_SERVER_MAX_PORT) {
    showError(t('端口需在 {min} 到 {max} 之间', { min: MCP_SERVER_MIN_PORT, max: MCP_SERVER_MAX_PORT }))
    port.value = normalizeMcpServerConfig({ port: port.value }).port
    return
  }
  saving.value = true
  try {
    const ok = await patchConfig({
      extensions: { mcp_server: { enabled: enabled.value, port: nextPort } }
    })
    if (!ok) {
      showError(t('保存 MCP Server 配置失败'))
      return
    }
    await waitForStatus(() =>
      enabled.value ? status.value.running || Boolean(status.value.error) : !status.value.running
    )
    if (!enabled.value) {
      showSuccess(t('MCP Server 已停止'))
    } else if (status.value.running) {
      showSuccess(t('MCP Server 已启动'))
    } else if (status.value.error) {
      showError(status.value.error)
    }
  } finally {
    saving.value = false
  }
}

function toggleEnabled(next) {
  if (saving.value || loading.value) return
  enabled.value = Boolean(next)
  save()
}

async function copy(text: string, options: any = {}) {
  if (!text) return
  const copied = options.sensitive ? await copySensitiveToClipboard(String(text)) : await copyToClipboard(String(text))
  if (copied) showSuccess(t('已复制到剪贴板'))
  else showError(t('复制失败'))
}

onMounted(load)
</script>

<style scoped lang="scss">
.mcp-out-panel {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 16px;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  background: var(--surface);
}

.mcp-out-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.mcp-out-title {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: var(--font-size-md);
  color: var(--text-primary);
}

.mcp-out-tag {
  padding: 2px 8px;
  border-radius: var(--radius-pill);
  border: 1px solid var(--border-color);
  background: var(--surface-muted);
  color: var(--text-tertiary);
  font-size: var(--font-size-xs);
}

.mcp-out-tag.running {
  color: var(--success-dark);
  border-color: rgba(var(--success-rgb), 0.35);
  background: rgba(var(--success-rgb), 0.1);
}

.mcp-out-tag.failed {
  color: var(--error-dark);
  border-color: rgba(var(--error-rgb), 0.35);
  background: rgba(var(--error-rgb), 0.1);
}

.mcp-out-toggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--text-secondary);
  font-size: var(--font-size-sm);
  white-space: nowrap;
}

.mcp-out-hint,
.mcp-out-note {
  margin: 0;
  color: var(--text-tertiary);
  font-size: var(--font-size-xs);
  line-height: 1.5;
}

.mcp-out-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.mcp-out-label {
  flex-shrink: 0;
  width: 72px;
  color: var(--text-secondary);
  font-size: var(--font-size-sm);
}

.mcp-out-port {
  width: 140px;
}

.mcp-out-code {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  padding: 4px 8px;
  border: 1px dashed var(--border-color);
  border-radius: var(--radius-sm);
  color: var(--text-primary);
  font-family: var(--font-mono);
  font-size: var(--font-size-dense);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mcp-out-code.is-token {
  word-break: break-all;
  white-space: normal;
}

.mcp-out-error {
  margin: 0;
  color: var(--error-dark);
  font-size: var(--font-size-sm);
}

.mcp-out-config {
  border: 1px dashed var(--border-color);
  border-radius: var(--radius-sm);
  padding: 6px 10px;
  font-size: var(--font-size-sm);
}

.mcp-out-config summary {
  cursor: pointer;
  color: var(--text-secondary);
}

.mcp-out-json {
  margin: 8px 0 0;
  padding: 10px;
  overflow-x: auto;
  border-radius: var(--radius-sm);
  background: var(--surface-muted);
  color: var(--text-primary);
  font-family: var(--font-mono);
  font-size: var(--font-size-dense);
  line-height: 1.5;
}

.mcp-out-config-actions {
  display: flex;
  justify-content: flex-end;
  margin-top: 8px;
}

.mcp-out-tools {
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.mcp-out-tools code {
  padding: 2px 6px;
  border-radius: var(--radius-sm);
  background: var(--surface-muted);
  color: var(--text-secondary);
  font-family: var(--font-mono);
  font-size: var(--font-size-xs);
}
</style>
