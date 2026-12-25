<template>
  <section class="setting-section">
    <div class="setting-section-head">
      <h3 class="setting-section-title">{{ t('数据库概览') }}</h3>
    </div>
    <div class="setting-section-body">
      <div v-if="error" class="setting-row is-block">
        <span class="setting-row-desc storage-error">{{ error }}</span>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('统计信息') }}</span>
          <span class="setting-row-desc">
            {{ generatedAt ? t('更新于 {p0}', { p0: formatRelativeTime(generatedAt) }) : t('未获取') }}
          </span>
        </div>
        <div class="setting-row-control">
          <AppButton type="button" :disabled="loading" @click="load">
            {{ loading ? t('刷新中…') : t('刷新') }}
          </AppButton>
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('数据库文件') }}</span>
          <span class="setting-row-desc storage-path" :title="stats?.database?.path || ''">
            {{ stats?.database?.path || t('未获取') }}
          </span>
          <span class="setting-row-desc">
            {{
              t('主库 {p0} · WAL {p1} · 共享内存 {p2}', {
                p0: formatBytes(stats?.database?.size),
                p1: formatBytes(stats?.database?.walSize),
                p2: formatBytes(stats?.database?.shmSize)
              })
            }}
          </span>
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('剪贴板图片存储') }}</span>
          <span class="setting-row-desc storage-path" :title="stats?.clipboardImages?.path || ''">
            {{ stats?.clipboardImages?.path || t('未获取') }}
          </span>
          <span class="setting-row-desc">
            {{
              t('{p0} 张图片 · 占用 {p1}', {
                p0: stats?.clipboardImages?.count ?? 0,
                p1: formatBytes(stats?.clipboardImages?.bytes)
              })
            }}
          </span>
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('页面使用') }}</span>
          <span class="setting-row-desc">
            {{
              t('{p0} 页 × {p1}，空闲 {p2} 页（{p3}）', {
                p0: stats?.pages?.pageCount ?? 0,
                p1: formatBytes(stats?.pages?.pageSize),
                p2: stats?.pages?.freePages ?? 0,
                p3: formatBytes(stats?.pages?.freeBytes)
              })
            }}
          </span>
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('整理数据库') }}</span>
          <span class="setting-row-desc">
            {{ t('执行 VACUUM 回收已删除数据占用的空间，数据量较大时可能需要一些时间。') }}
          </span>
        </div>
        <div class="setting-row-control">
          <AppButton type="button" :disabled="vacuuming || loading" @click="runVacuum">
            {{ vacuuming ? t('整理中…') : t('立即整理') }}
          </AppButton>
        </div>
      </div>
    </div>
  </section>

  <section class="setting-section">
    <div class="setting-section-head">
      <h3 class="setting-section-title">{{ t('保留策略') }}</h3>
      <span class="setting-section-desc">
        {{ t('应用启动时自动清理超过保留期的历史数据，修改后将在下次启动时生效；置顶会话与手动清理不受影响') }}
      </span>
    </div>
    <div class="setting-section-body">
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('会话保留') }}</span>
          <span class="setting-row-desc">{{ t('删除超过保留期的 AI 会话及其消息与全文索引，置顶会话始终保留') }}</span>
        </div>
        <div class="setting-row-control">
          <AppSelect v-model="chatRetentionDays" :options="retentionOptions" :placeholder="t('选择天数')" />
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('活动记录保留') }}</span>
          <span class="setting-row-desc">{{ t('删除超过保留期的活动时间线记录，通知中心仍按条数上限清理') }}</span>
        </div>
        <div class="setting-row-control">
          <AppSelect v-model="activityRetentionDays" :options="retentionOptions" :placeholder="t('选择天数')" />
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('AI 用量保留') }}</span>
          <span class="setting-row-desc">{{
            t('删除超过保留期的 AI 用量与费用记录，预算统计只覆盖保留期内数据')
          }}</span>
        </div>
        <div class="setting-row-control">
          <AppSelect v-model="usageRetentionDays" :options="usageRetentionOptions" :placeholder="t('选择天数')" />
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('剪贴板保留') }}</span>
          <span class="setting-row-desc">{{
            t('删除超过保留期的剪贴板历史，置顶内容始终保留；另有条数与图片容量上限')
          }}</span>
        </div>
        <div class="setting-row-control">
          <AppSelect v-model="clipboardRetentionDays" :options="retentionOptions" :placeholder="t('选择天数')" />
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('智能体运行数据保留') }}</span>
          <span class="setting-row-desc">{{
            t('删除超过保留期的运行轨迹、工具结果文件与文件快照，释放磁盘空间')
          }}</span>
        </div>
        <div class="setting-row-control">
          <AppSelect v-model="agentRetentionDays" :options="retentionOptions" :placeholder="t('选择天数')" />
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('数据库审计保留') }}</span>
          <span class="setting-row-desc">{{ t('删除超过保留期的数据库审计日志，审计页仍按条数上限清理') }}</span>
        </div>
        <div class="setting-row-control">
          <AppSelect v-model="auditRetentionDays" :options="retentionOptions" :placeholder="t('选择天数')" />
        </div>
      </div>
    </div>
  </section>

  <section class="setting-section">
    <div class="setting-section-head">
      <h3 class="setting-section-title">{{ t('备份与恢复') }}</h3>
      <span class="setting-section-desc">
        {{ t('备份数据库、配置与用户数据；恢复会覆盖当前数据并重启应用。') }}
      </span>
    </div>
    <div class="setting-section-body">
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('创建备份') }}</span>
          <span class="setting-row-desc">
            {{ t('包含数据库、配置文件、密码保险库、AI 记忆与已安装的扩展；密钥文件会一并备份，请妥善保管。') }}
          </span>
          <span v-if="lastBackupPath" class="setting-row-desc storage-path" :title="lastBackupPath">
            {{ lastBackupPath }}
          </span>
        </div>
        <div class="setting-row-control">
          <AppButton type="button" :disabled="backingUp" @click="createBackup">
            {{ backingUp ? t('备份中…') : t('创建备份') }}
          </AppButton>
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('自动备份') }}</span>
          <span class="setting-row-desc">
            {{ t('启动时自动备份到指定目录，每个目录每天最多一份，并按保留数量清理旧备份') }}
          </span>
          <span v-if="backupSettings.directory" class="setting-row-desc storage-path" :title="backupSettings.directory">
            {{ backupSettings.directory }}
          </span>
          <span v-else class="setting-row-desc">{{ t('尚未选择自动备份目录') }}</span>
        </div>
        <div class="setting-row-control">
          <AppButton type="button" size="sm" @click="pickBackupDirectory">{{ t('选择目录…') }}</AppButton>
          <AppSwitch v-model="autoBackupEnabled" />
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('自动备份保留数量') }}</span>
          <span class="setting-row-desc">{{ t('自动备份目录中只保留最近几份，更早的备份会被删除') }}</span>
        </div>
        <div class="setting-row-control">
          <AppSelect v-model="backupKeep" :options="backupKeepOptions" :placeholder="t('选择数量')" />
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('恢复备份') }}</span>
          <span class="setting-row-desc">
            {{ t('从备份目录恢复数据，操作前会自动保存当前数据的安全副本，完成后应用将自动重启。') }}
          </span>
        </div>
        <div class="setting-row-control">
          <AppButton type="button" :disabled="restoring" @click="pickRestore">
            {{ restoring ? t('恢复中…') : t('选择备份…') }}
          </AppButton>
        </div>
      </div>
    </div>
  </section>

  <section class="setting-section">
    <div class="setting-section-head">
      <h3 class="setting-section-title">{{ t('数据表') }}</h3>
      <span class="setting-section-desc">{{ t('行数与数据页占用，体积不含索引。') }}</span>
    </div>
    <div class="setting-section-body">
      <div v-for="table in tables" :key="table.name" class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ tableLabel(table.name) }}</span>
          <span v-if="tableLabel(table.name) !== table.name" class="setting-row-desc storage-path">
            {{ table.name }}
          </span>
        </div>
        <div class="setting-row-control">
          <span class="storage-metric">{{ tableMetric(table) }}</span>
        </div>
      </div>
      <div v-if="!tables.length" class="setting-row">
        <span class="setting-row-desc">{{ t('暂无数据表') }}</span>
      </div>
    </div>
  </section>

  <section class="setting-section">
    <div class="setting-section-head">
      <h3 class="setting-section-title">{{ t('会话占用') }}</h3>
      <span class="setting-section-desc">
        {{ t('按消息内容大小排序；清理后会话保留，消息与全文索引会被删除。') }}
      </span>
    </div>
    <div class="setting-section-body">
      <div v-for="session in sessions" :key="session.id" class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label storage-session-title">{{ session.title || t('未命名会话') }}</span>
          <span class="setting-row-desc">
            {{
              t('{p0} 条消息 · {p1} · {p2}', {
                p0: session.messages,
                p1: formatBytes(session.bytes),
                p2: formatRelativeTime(session.updatedAt)
              })
            }}
          </span>
        </div>
        <div class="setting-row-control">
          <AppButton type="button" :disabled="clearingId === session.id" @click="requestClear(session)">
            {{ clearingId === session.id ? t('清理中…') : t('清理消息') }}
          </AppButton>
        </div>
      </div>
      <div v-if="!sessions.length" class="setting-row">
        <span class="setting-row-desc">{{ t('暂无会话消息') }}</span>
      </div>
    </div>
  </section>

  <MessageDialog
    :visible="Boolean(clearTarget)"
    type="confirm"
    :title="t('清理会话消息')"
    :message="clearMessage"
    @confirm="confirmClear"
    @cancel="clearTarget = null"
  />

  <MessageDialog
    :visible="Boolean(restorePreview)"
    type="confirm"
    :title="t('恢复应用备份')"
    :message="restoreMessage"
    @confirm="confirmRestore"
    @cancel="restorePreview = null"
  />
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  appBackupCreate,
  appBackupInspect,
  appBackupRestore,
  chatClearMessages,
  patchConfig,
  selectDirectory,
  storageStats,
  storageVacuum
} from '@/ipc'
import { useConfig, useToast } from '@/composables'
import { t } from '@/i18n'
import { formatBytes, formatRelativeTime } from '@/utils/format'
import { RETENTION_DAY_OPTIONS, normalizeRetentionConfig } from '@shared/retention'
import { APP_BACKUP_KEEP_OPTIONS, normalizeAppBackupConfig } from '@shared/appBackupSettings'
import AppButton from '@/components/base/AppButton/AppButton.vue'
import AppSelect from '@/components/base/AppSelect/AppSelect.vue'
import AppSwitch from '@/components/base/AppSwitch/AppSwitch.vue'
import MessageDialog from '@/components/base/MessageDialog/MessageDialog.vue'

const TABLE_LABELS = {
  chat_sessions: 'AI 会话',
  chat_messages: '会话消息',
  chat_messages_fts: '会话全文索引',
  work_outputs: '运行产物',
  work_outputs_fts: '运行产物全文索引',
  image_uploads: '图床上传历史',
  run_traces: '运行轨迹',
  tool_results: '工具结果',
  tool_snapshots: '文件快照索引',
  db_query_history: '数据库查询历史',
  db_sql_snippets: 'SQL 收藏',
  db_sql_folders: 'SQL 收藏夹',
  memory_entries: 'AI 记忆',
  clipboard_history: '剪贴板历史',
  drafts: '草稿',
  app_state: '应用状态',
  notifications: '通知中心',
  db_audit_log: '数据库审计日志',
  activity_events: '活动时间线',
  automation_runs: '自动化运行记录',
  ai_usage_events: 'AI 用量记录',
  user_snippets: '用户代码片段',
  knowledge_files: '知识库文件',
  knowledge_files_fts: '知识库全文索引',
  http_collections: 'HTTP 集合',
  http_requests: 'HTTP 请求模板',
  http_environments: 'HTTP 环境变量',
  http_history: 'HTTP 请求历史',
  sql_templates: 'SQL 模板',
  email_templates: '邮件模板',
  workflows: '工作流',
  workflow_runs: '工作流运行记录'
}

const toast = useToast()
const { config } = useConfig()
const stats = ref(null)
const loading = ref(false)
const error = ref('')
const vacuuming = ref(false)
const clearingId = ref('')
const clearTarget = ref(null)
const backingUp = ref(false)
const restoring = ref(false)
const lastBackupPath = ref('')
const restorePreview = ref(null)

const tables = computed(() => (Array.isArray(stats.value?.tables) ? stats.value.tables : []))
const sessions = computed(() => (Array.isArray(stats.value?.sessions) ? stats.value.sessions : []))
const generatedAt = computed(() => Number(stats.value?.generatedAt) || 0)

const retention = computed(() => normalizeRetentionConfig(config.value?.app?.retention))
const retentionOptions = computed(() =>
  RETENTION_DAY_OPTIONS.map((option) => ({ value: option.value, label: t(option.label), hint: t(option.hint) }))
)
const usageRetentionOptions = computed(() => retentionOptions.value.filter((option) => option.value > 0))

function updateRetention(partial) {
  const next = { ...retention.value, ...partial }
  void patchConfig({ app: { retention: next } }).then((success) => {
    if (!success) toast.showError(t('保存保留策略失败'))
  })
}

const chatRetentionDays = computed({
  get: () => retention.value.chat_days,
  set: (value) => updateRetention({ chat_days: Number(value) })
})
const activityRetentionDays = computed({
  get: () => retention.value.activity_days,
  set: (value) => updateRetention({ activity_days: Number(value) })
})
const usageRetentionDays = computed({
  get: () => retention.value.usage_days,
  set: (value) => updateRetention({ usage_days: Number(value) })
})
const clipboardRetentionDays = computed({
  get: () => retention.value.clipboard_days,
  set: (value) => updateRetention({ clipboard_days: Number(value) })
})
const agentRetentionDays = computed({
  get: () => retention.value.agent_days,
  set: (value) => updateRetention({ agent_days: Number(value) })
})
const auditRetentionDays = computed({
  get: () => retention.value.audit_days,
  set: (value) => updateRetention({ audit_days: Number(value) })
})

const backupSettings = computed(() => normalizeAppBackupConfig(config.value?.app?.backup))

function updateBackupSettings(partial) {
  const next = { ...backupSettings.value, ...partial }
  void patchConfig({ app: { backup: next } }).then((success) => {
    if (!success) toast.showError(t('保存自动备份设置失败'))
  })
}

const autoBackupEnabled = computed({
  get: () => backupSettings.value.auto_enabled,
  set: (value) => updateBackupSettings({ auto_enabled: value === true })
})

const backupKeep = computed({
  get: () => backupSettings.value.keep,
  set: (value) => updateBackupSettings({ keep: Number(value) })
})

const backupKeepOptions = computed(() =>
  APP_BACKUP_KEEP_OPTIONS.map((value) => ({
    value,
    label: t('保留最近 {p0} 份', { p0: value })
  }))
)

async function pickBackupDirectory() {
  const dir = await selectDirectory()
  if (typeof dir === 'string' && dir) updateBackupSettings({ directory: dir })
}

const clearMessage = computed(() =>
  clearTarget.value
    ? t('将删除「{p0}」的全部 {p1} 条消息，并同步清理全文索引，且无法恢复。', {
        p0: clearTarget.value.title || t('未命名会话'),
        p1: clearTarget.value.messages
      })
    : ''
)
const restoreMessage = computed(() => {
  const preview = restorePreview.value
  const summary = preview?.summary
  if (!summary) return ''
  const message = t(
    '备份创建于 {p0}（版本 {p1}，共 {p2} 个文件，{p3}）。恢复将覆盖当前数据库、配置与用户数据，完成后应用会自动重启。',
    {
      p0: formatRelativeTime(summary.createdAt),
      p1: summary.appVersion || '—',
      p2: summary.fileCount,
      p3: formatBytes(summary.totalBytes)
    }
  )
  const plan = preview?.plan
  if (!plan) return message
  return `${message}${t('其中覆盖 {p0} 项、新增 {p1} 项、删除 {p2} 项。', {
    p0: plan.overwrite ?? 0,
    p1: plan.add ?? 0,
    p2: plan.delete ?? 0
  })}`
})

function tableLabel(name) {
  const label = TABLE_LABELS[name]
  return label ? t(label) : name
}

function tableMetric(table) {
  return t('{p0} 行 · {p1}', {
    p0: table.rows,
    p1: table.bytes === null ? '—' : formatBytes(table.bytes)
  })
}

async function load() {
  if (loading.value) return
  loading.value = true
  error.value = ''
  try {
    const result = await storageStats()
    if (result?.success) stats.value = result
    else error.value = result?.error || t('读取存储信息失败')
  } catch {
    error.value = t('读取存储信息失败')
  } finally {
    loading.value = false
  }
}

async function runVacuum() {
  if (vacuuming.value) return
  vacuuming.value = true
  try {
    const result = await storageVacuum()
    if (result?.success) {
      stats.value = result
      toast.showSuccess(t('数据库已整理'))
    } else {
      toast.showError(result?.error || t('数据库整理失败'))
    }
  } catch {
    toast.showError(t('数据库整理失败'))
  } finally {
    vacuuming.value = false
  }
}

function requestClear(session) {
  clearTarget.value = session
}

async function confirmClear() {
  const target = clearTarget.value
  clearTarget.value = null
  if (!target) return
  clearingId.value = target.id
  try {
    const cleared = await chatClearMessages(target.id)
    if (cleared) {
      toast.showSuccess(t('已清理会话消息'))
      await load()
    } else {
      toast.showError(t('清理会话消息失败'))
    }
  } catch {
    toast.showError(t('清理会话消息失败'))
  } finally {
    clearingId.value = ''
  }
}

async function createBackup() {
  if (backingUp.value) return
  backingUp.value = true
  try {
    const result = await appBackupCreate()
    if (result?.canceled) return
    if (result?.success) {
      lastBackupPath.value = result.path || ''
      toast.showSuccess(t('备份已创建'))
    } else {
      toast.showError(result?.error || t('创建备份失败'))
    }
  } catch {
    toast.showError(t('创建备份失败'))
  } finally {
    backingUp.value = false
  }
}

async function pickRestore() {
  if (restoring.value) return
  try {
    const result = await appBackupInspect()
    if (result?.canceled) return
    if (result?.success) restorePreview.value = result
    else toast.showError(result?.error || t('读取备份失败'))
  } catch {
    toast.showError(t('读取备份失败'))
  }
}

async function confirmRestore() {
  const target = restorePreview.value
  restorePreview.value = null
  if (!target) return
  restoring.value = true
  try {
    const result = await appBackupRestore()
    if (result?.success) toast.showSuccess(t('恢复完成，应用即将重启'))
    else toast.showError(result?.error || t('恢复备份失败'))
  } catch {
    toast.showError(t('恢复备份失败'))
  } finally {
    restoring.value = false
  }
}

onMounted(load)
</script>
