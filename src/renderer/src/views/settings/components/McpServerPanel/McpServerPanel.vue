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
        <span>{{ enabled ? t('已启用') : t('已停用') }}</span>
      </label>
    </header>

    <p class="mcp-out-hint">
      {{
        t(
          '启用后，本机 MCP 客户端可通过 HTTP 调用 NToolBox 的只读工具与自定义发布的技能；服务仅监听 127.0.0.1，请求需携带访问令牌，网关提供渐进式工具发现、权限白名单、限流、审计与 PII 脱敏。'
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
    </div>

    <div class="mcp-out-gateway">
      <label class="mcp-out-check">
        <AppSwitch v-model="progressiveDiscovery" :disabled="loading || saving" />
        <span>{{ t('渐进式工具发现') }}</span>
      </label>
      <label class="mcp-out-check">
        <AppSwitch v-model="maskPii" :disabled="loading || saving" />
        <span>{{ t('PII 脱敏') }}</span>
      </label>
      <label class="mcp-out-check">
        <AppSwitch v-model="auditLog" :disabled="loading || saving" />
        <span>{{ t('审计日志') }}</span>
      </label>
      <label class="mcp-out-check">
        <AppSwitch v-model="allowWrite" :disabled="loading || saving" />
        <span>{{ t('允许写操作') }}</span>
      </label>
      <label class="mcp-out-check">
        <AppSwitch v-model="allowDestructive" :disabled="loading || saving || !allowWrite" />
        <span>{{ t('允许破坏性操作（文件删除、命令执行等；默认关闭）') }}</span>
      </label>
    </div>
    <p class="mcp-out-hint">
      {{
        t(
          '渐进式工具发现开启后 tools/list 只返回搜索/描述/调用三个轻量入口，按需加载完整说明节省 token；默认只读网关会拒绝自定义技能的写操作，PII 脱敏会处理返回内容与审计参数中的邮箱、手机号、证件号和银行卡号。'
        )
      }}
    </p>

    <div class="mcp-out-row">
      <span class="mcp-out-label">{{ t('限流') }}</span>
      <AppInput
        v-model.number="rateLimitPerMin"
        type="number"
        class="mcp-out-port"
        :min="0"
        :max="MCP_SERVER_RATE_LIMIT_MAX"
        :disabled="loading || saving"
      />
      <span class="mcp-out-unit">{{ t('次/分钟（0 不限）') }}</span>
    </div>
    <div class="mcp-out-row">
      <span class="mcp-out-label">{{ t('允许工具') }}</span>
      <AppInput
        v-model="allowedTools"
        class="mcp-out-grow"
        :placeholder="t('逗号分隔的工具名，留空表示不限制')"
        :disabled="loading || saving"
      />
    </div>

    <div class="mcp-out-custom">
      <div class="mcp-out-custom-head">
        <span class="mcp-out-label">{{ t('自定义发布工具') }}</span>
        <span class="mcp-out-hint">{{
          t('把任意 NToolBox 技能发布为 MCP 工具，留空名称将自动生成 ntb_ 前缀工具名')
        }}</span>
      </div>
      <div v-if="customTools.length" class="mcp-out-custom-list">
        <div v-for="tool in customTools" :key="tool.name" class="mcp-out-custom-item">
          <code>{{ tool.name }}</code>
          <span class="mcp-out-custom-skill">{{ tool.skill }}</span>
          <span class="mcp-out-custom-desc">{{ tool.description || t('使用技能默认说明') }}</span>
          <button
            type="button"
            class="mcp-out-remove"
            :aria-label="t('移除工具')"
            :disabled="loading || saving"
            @click="removeCustomTool(tool.name)"
          >
            ×
          </button>
        </div>
      </div>
      <div class="mcp-out-custom-add">
        <AppInput
          v-model="newTool.name"
          class="mcp-out-custom-name"
          :placeholder="t('工具名（可选）')"
          :disabled="loading || saving"
        />
        <AppSelect
          v-model="newTool.skill"
          class="mcp-out-custom-skill-select"
          :options="skillOptions"
          :placeholder="t('选择技能')"
          :disabled="loading || saving"
        />
        <AppInput
          v-model="newTool.description"
          class="mcp-out-grow"
          :placeholder="t('工具说明（可选）')"
          :disabled="loading || saving"
        />
        <AppButton type="button" size="sm" :disabled="loading || saving" @click="addCustomTool">
          {{ t('添加') }}
        </AppButton>
      </div>
      <p v-if="customToolError" class="mcp-out-error" role="alert">{{ customToolError }}</p>
    </div>

    <div class="mcp-out-row">
      <span class="mcp-out-label"></span>
      <AppButton type="button" :disabled="loading || saving" @click="save">
        {{ saving ? t('应用中…') : t('保存并应用') }}
      </AppButton>
    </div>

    <p v-if="status.error" class="mcp-out-error">{{ status.error }}</p>

    <template v-if="status.running">
      <div class="mcp-out-row">
        <span class="mcp-out-label">{{ t('服务端点') }}</span>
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

      <details class="mcp-out-config" open>
        <summary>{{ t('网关状态与审计') }}</summary>
        <p class="mcp-out-hint">
          {{
            t('累计调用 {calls} 次 · 成功 {success} 次 · 失败 {errors} 次 · 拒绝 {denied} 次 · 限流 {limited} 次', {
              calls: status.stats.calls,
              success: status.stats.success,
              errors: status.stats.errors,
              denied: status.stats.denied,
              limited: status.stats.rateLimited
            })
          }}
        </p>
        <ul v-if="recentAudit.length" class="mcp-out-audit">
          <li v-for="(entry, index) in recentAudit" :key="`${entry.ts}-${index}`">
            <span class="mcp-out-audit-time">{{ formatTime(entry.ts) }}</span>
            <code>{{ entry.tool }}</code>
            <span class="mcp-out-audit-status" :class="entry.status">{{ entry.status }}</span>
            <span v-if="entry.error" class="mcp-out-audit-error">{{ entry.error }}</span>
            <span v-else class="mcp-out-audit-args">{{ entry.args }}</span>
          </li>
        </ul>
        <p v-else class="mcp-out-hint">{{ t('暂无审计记录') }}</p>
      </details>
    </template>

    <p class="mcp-out-note">
      {{ t('令牌保存在数据目录（仅当前用户可读），不会写入 config.json 或配置导出文件。') }}
    </p>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { getConfig, mcpServerStatus, patchConfig, skillsList } from '@/ipc'
import AppButton from '@/components/base/AppButton/AppButton.vue'
import AppInput from '@/components/base/AppInput/AppInput.vue'
import AppSelect from '@/components/base/AppSelect/AppSelect.vue'
import AppSwitch from '@/components/base/AppSwitch/AppSwitch.vue'
import { useToast } from '@/composables'
import { t } from '@/i18n'
import { copySensitiveToClipboard, copyToClipboard } from '@/utils/clipboard'
import {
  MCP_SERVER_DEFAULT_PORT,
  MCP_SERVER_MAX_PORT,
  MCP_SERVER_MIN_PORT,
  MCP_SERVER_RATE_LIMIT_MAX,
  normalizeMcpServerConfig,
  validateMcpCustomTool
} from '@shared/mcpServer'

const { showSuccess, showError } = useToast()

const loading = ref(true)
const saving = ref(false)
const enabled = ref(false)
const port = ref(MCP_SERVER_DEFAULT_PORT)
const progressiveDiscovery = ref(false)
const maskPii = ref(true)
const auditLog = ref(true)
const allowWrite = ref(false)
const allowDestructive = ref(false)
const rateLimitPerMin = ref(60)
const allowedTools = ref('')
const customTools = ref<any[]>([])
const customToolError = ref('')
const skillOptions = ref<any[]>([])
const newTool = ref({ name: '', skill: '', description: '' })
const status = ref<any>({
  enabled: false,
  port: MCP_SERVER_DEFAULT_PORT,
  running: false,
  url: '',
  token: '',
  error: '',
  tools: [],
  gateway: {},
  stats: {
    calls: 0,
    success: 0,
    errors: 0,
    denied: 0,
    rateLimited: 0,
    totalDurationMs: 0,
    lastCallAt: 0
  },
  recentAudit: []
})
const recentAudit = computed(() => {
  const list = Array.isArray(status.value.recentAudit) ? status.value.recentAudit : []
  return list.slice(-8).reverse()
})

function formatTime(ts) {
  const date = new Date(Number(ts) || 0)
  if (Number.isNaN(date.getTime())) return ''
  const pad = (value) => String(value).padStart(2, '0')
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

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
      tools: Array.isArray(result.tools) ? result.tools : [],
      stats: { ...status.value.stats, ...(result.stats || {}) },
      recentAudit: Array.isArray(result.recentAudit) ? result.recentAudit : []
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
    progressiveDiscovery.value = settings.progressive_discovery
    maskPii.value = settings.mask_pii
    auditLog.value = settings.audit_log
    allowWrite.value = settings.allow_write
    allowDestructive.value = settings.allow_destructive
    rateLimitPerMin.value = settings.rate_limit_per_min
    allowedTools.value = settings.allowed_tools.join(', ')
    customTools.value = settings.custom_tools.map((tool) => ({ ...tool }))
    customToolError.value = ''
    try {
      const skills = await skillsList()
      skillOptions.value = (Array.isArray(skills) ? skills : [])
        .filter((skill) => skill?.name && skill.enabled !== false)
        .map((skill) => ({ value: skill.name, label: skill.name, hint: skill.description || '' }))
    } catch {
      skillOptions.value = []
    }
  } finally {
    loading.value = false
  }
  await refreshStatus()
}

function addCustomTool() {
  const validation = validateMcpCustomTool(newTool.value, {
    existingNames: customTools.value.map((tool) => tool.name),
    fallbackSuffix: customTools.value.length + 1
  })
  if (!validation.ok) {
    const message =
      validation.reason === 'missing_skill'
        ? t('请选择技能')
        : validation.reason === 'duplicate_name' || validation.reason === 'reserved_name'
          ? t('工具名已存在')
          : t('名称无效')
    customToolError.value = message
    showError(message)
    return
  }
  customToolError.value = ''
  customTools.value = [...customTools.value, validation.tool]
  newTool.value = { name: '', skill: '', description: '' }
}

function removeCustomTool(name) {
  customTools.value = customTools.value.filter((tool) => tool.name !== name)
  customToolError.value = ''
}

watch(
  newTool,
  () => {
    customToolError.value = ''
  },
  { deep: true }
)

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
  const rate = Math.floor(Number(rateLimitPerMin.value))
  if (!Number.isFinite(rate) || rate < 0 || rate > MCP_SERVER_RATE_LIMIT_MAX) {
    showError(t('限流需在 0 到 {max} 之间', { max: MCP_SERVER_RATE_LIMIT_MAX }))
    rateLimitPerMin.value = normalizeMcpServerConfig({ rate_limit_per_min: rateLimitPerMin.value }).rate_limit_per_min
    return
  }
  const allowed = Array.from(
    new Set(
      allowedTools.value
        .split(/[\s,，]+/)
        .map((item) => item.trim())
        .filter(Boolean)
    )
  )
  saving.value = true
  try {
    const ok = await patchConfig({
      extensions: {
        mcp_server: {
          enabled: enabled.value,
          port: nextPort,
          progressive_discovery: progressiveDiscovery.value,
          allowed_tools: allowed,
          rate_limit_per_min: rate,
          audit_log: auditLog.value,
          mask_pii: maskPii.value,
          allow_write: allowWrite.value,
          allow_destructive: allowWrite.value && allowDestructive.value,
          custom_tools: customTools.value.map((tool) => ({
            name: tool.name,
            skill: tool.skill,
            description: tool.description || ''
          }))
        }
      }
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

.mcp-out-grow {
  flex: 1;
  min-width: 0;
}

.mcp-out-unit {
  color: var(--text-tertiary);
  font-size: var(--font-size-xs);
  white-space: nowrap;
}

.mcp-out-gateway {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 18px;
}

.mcp-out-check {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--text-secondary);
  font-size: var(--font-size-sm);
}

.mcp-out-custom {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px;
  border: 1px dashed var(--border-color);
  border-radius: var(--radius-sm);
}

.mcp-out-custom-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.mcp-out-custom-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.mcp-out-custom-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 8px;
  border-radius: var(--radius-sm);
  background: var(--surface-muted);
  font-size: var(--font-size-xs);
}

.mcp-out-custom-item code {
  flex-shrink: 0;
  color: var(--text-primary);
  font-family: var(--font-mono);
}

.mcp-out-custom-skill {
  flex-shrink: 0;
  color: var(--accent-color);
}

.mcp-out-custom-desc {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  color: var(--text-tertiary);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mcp-out-remove {
  flex-shrink: 0;
  width: 20px;
  height: 20px;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: var(--text-tertiary);
  cursor: pointer;
  line-height: 1;
}

.mcp-out-remove:hover {
  background: var(--surface-hover);
  color: var(--text-primary);
}

.mcp-out-custom-add {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.mcp-out-custom-name {
  width: 150px;
}

.mcp-out-custom-skill-select {
  width: 170px;
}

.mcp-out-audit {
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-height: 200px;
  overflow-y: auto;
}

.mcp-out-audit li {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 3px 6px;
  border-radius: var(--radius-sm);
  background: var(--surface-muted);
  font-size: var(--font-size-xs);
  min-width: 0;
}

.mcp-out-audit-time {
  flex-shrink: 0;
  color: var(--text-tertiary);
  font-variant-numeric: tabular-nums;
}

.mcp-out-audit-status {
  flex-shrink: 0;
  padding: 0 6px;
  border-radius: var(--radius-pill);
  background: var(--surface);
  color: var(--text-secondary);
}

.mcp-out-audit-status.success {
  color: var(--success-dark);
}

.mcp-out-audit-status.denied,
.mcp-out-audit-status.error {
  color: var(--error-dark);
}

.mcp-out-audit-args,
.mcp-out-audit-error {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-tertiary);
}

.mcp-out-audit-error {
  color: var(--error-dark);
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
