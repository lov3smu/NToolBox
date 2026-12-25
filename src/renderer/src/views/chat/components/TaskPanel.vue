<template>
  <section class="task-panel" :aria-label="t('任务')">
    <header class="task-head">
      <div class="task-heading">
        <span class="task-eyebrow">{{ t('任务') }}</span>
        <h2 class="task-title">{{ task.title || t('未命名任务') }}</h2>
      </div>
      <div class="task-head-actions">
        <AppButton size="xs" variant="ghost" @click="emit('open-work')">{{ t('任务总览') }}</AppButton>
        <span class="task-status" :class="`is-${task.status}`">{{ statusLabel }}</span>
      </div>
    </header>

    <div class="task-grid">
      <article class="task-card">
        <div class="task-card-head">
          <span class="task-label">{{ t('目标') }}</span>
          <AppButton v-if="!editing" size="xs" variant="ghost" @click="startEdit">{{ t('编辑') }}</AppButton>
        </div>
        <template v-if="editing">
          <AppTextarea v-model="editGoal" class="task-goal-input" rows="2" :placeholder="t('描述这次任务的目标')" />
          <div class="task-edit-row">
            <AppSelect v-model="editStatus" size="sm" :options="statusOptions" />
            <AppButton size="sm" variant="primary" @click="saveTask">{{ t('保存') }}</AppButton>
            <AppButton size="sm" @click="editing = false">{{ t('取消') }}</AppButton>
          </div>
        </template>
        <p v-else class="task-goal">{{ task.goal || t('发送第一条消息后生成任务目标') }}</p>
        <div class="task-meta">
          <span>{{ t('工作区：{path}', { path: task.workspace || t('未绑定') }) }}</span>
          <span>{{ t('运行 {count} 次', { count: task.runTotal }) }}</span>
        </div>
      </article>

      <article class="task-card">
        <span class="task-label">{{ t('执行计划') }}</span>
        <ol v-if="task.steps.length" class="task-steps">
          <li v-for="step in task.steps" :key="step.id || step.title" :class="`is-${step.status}`">
            <span class="task-step-dot" />
            <span>{{ step.title || t('未命名步骤') }}</span>
            <span class="task-step-state">{{ stepStateLabel(step.status) }}</span>
          </li>
        </ol>
        <p v-else class="task-empty">{{ t('暂无执行计划') }}</p>
      </article>

      <article class="task-card">
        <div class="task-card-head">
          <span class="task-label">{{ t('产物') }}</span>
          <span class="task-count">{{ task.artifacts.length }}</span>
        </div>
        <ul v-if="task.artifacts.length" class="task-artifacts">
          <li v-for="artifact in task.artifacts" :key="artifact.path" :title="artifact.path">
            <AppIcon name="file" :size="13" />
            <span>{{ artifact.path }}</span>
          </li>
        </ul>
        <p v-else class="task-empty">{{ t('本次任务尚未产生文件产物') }}</p>
      </article>
    </div>

    <article class="task-card task-list-card">
      <div class="task-card-head">
        <span class="task-label">{{ t('任务列表') }}</span>
        <AppSelect v-model="taskFilter" class="task-filter" size="xs" :options="taskFilterOptions" />
      </div>
      <div v-if="filteredTasks.length" class="task-list">
        <button
          v-for="session in filteredTasks"
          :key="session.id"
          type="button"
          class="task-list-item"
          :class="{ 'is-active': session.id === activeSessionId }"
          @click="emit('select-session', session.id)"
        >
          <span class="task-list-dot" :class="`is-${taskStatusOf(session)}`" />
          <span class="task-list-title">{{ session.title || t('未命名任务') }}</span>
          <span class="task-list-status">{{ taskStatusLabel(taskStatusOf(session)) }}</span>
        </button>
      </div>
      <p v-else class="task-empty">{{ t('当前筛选下没有任务') }}</p>
    </article>

    <article class="task-card task-template-card">
      <div class="task-card-head">
        <span class="task-label">{{ t('任务模板') }}</span>
        <AppButton size="xs" :disabled="templateBusy || !task.goal" @click="saveTemplate">
          {{ t('保存为模板') }}
        </AppButton>
      </div>
      <p v-if="templateMessage" class="task-template-message">{{ templateMessage }}</p>
      <div v-if="taskTemplates.length" class="task-template-list">
        <div v-for="template in taskTemplates" :key="template.id" class="task-template-item">
          <button type="button" class="task-template-main" @click="emit('create-task', template)">
            <span>{{ template.name }}</span>
            <small>{{ template.goal }}</small>
          </button>
          <button
            type="button"
            class="task-template-remove"
            :title="t('删除模板')"
            @click="removeTemplate(template.id)"
          >
            <AppIcon name="trash" :size="12" />
          </button>
        </div>
      </div>
      <p v-else class="task-empty">{{ t('暂无任务模板') }}</p>
    </article>

    <article v-if="taskHistory.length" class="task-card">
      <span class="task-label">{{ t('任务历史') }}</span>
      <ul class="task-history">
        <li v-for="entry in taskHistory" :key="entry.updatedAt">
          <span>{{ entry.goal || t('未命名任务') }}</span>
          <small>{{ taskStatusLabel(entry.status) }}</small>
        </li>
      </ul>
    </article>

    <article class="task-card task-context-card">
      <span class="task-label">{{ t('上下文来源') }}</span>
      <div class="task-context-grid">
        <div class="task-context-item">
          <AppIcon name="branch" :size="14" />
          <div>
            <strong>Git</strong>
            <span v-if="gitContext.isGit"
              >{{ gitContext.branch }} · {{ t('{count} 个变更', { count: gitContext.changes }) }}</span
            >
            <span v-else>{{ t('非 Git 工作区') }}</span>
          </div>
        </div>
        <div class="task-context-item">
          <AppIcon name="database" :size="14" />
          <div>
            <strong>{{ t('数据库') }} · {{ databaseConnections.length }}</strong>
            <span v-if="databaseConnections.length">{{
              databaseConnections
                .slice(0, 3)
                .map((item) => item.name)
                .filter(Boolean)
                .join('、')
            }}</span>
            <span v-else>{{ t('暂无已保存连接') }}</span>
          </div>
        </div>
        <div class="task-context-item">
          <AppIcon name="network" :size="14" />
          <div>
            <strong>{{ t('HTTP') }} · {{ httpCollections.length }}</strong>
            <span v-if="httpCollections.length">{{
              httpCollections
                .slice(0, 3)
                .map((item) => item.name)
                .filter(Boolean)
                .join('、')
            }}</span>
            <span v-else>{{ t('暂无 HTTP 集合') }}</span>
          </div>
        </div>
      </div>
    </article>

    <p v-if="backgroundMessage" class="task-template-message">{{ backgroundMessage }}</p>

    <footer class="task-actions">
      <AppButton v-if="task.lastRunId" size="sm" @click="emit('open-trace', { traceId: task.lastRunId })">
        {{ t('查看执行轨迹') }}
      </AppButton>
      <AppButton size="sm" :disabled="backgroundBusy || running || !task.goal" @click="runInBackground">
        {{ backgroundBusy ? t('启动中...') : t('后台运行') }}
      </AppButton>
      <AppButton
        v-if="canRetry"
        size="sm"
        variant="primary"
        :disabled="running"
        @click="emit('retry', task.lastAssistant)"
      >
        {{ t('重试任务') }}
      </AppButton>
      <AppButton
        v-if="canRollback"
        size="sm"
        variant="danger"
        :disabled="rollbackBusy"
        @click="emit('rollback', rollbackMessage)"
      >
        {{ t('撤销文件修改') }}
      </AppButton>
    </footer>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useConfig } from '@/composables'
import { t } from '@/i18n'
import { agentTaskStart, httpStateLoad, listRunTraces, patchConfig, readRunTrace } from '@/ipc'
import { deriveAgentTask, normalizeAgentTaskMeta } from '@shared/agentTask'
import { AppButton, AppIcon, AppSelect, AppTextarea } from '@/components'

const props = withDefaults(
  defineProps<{
    conversationId?: string
    workspace?: string
    title?: string
    running?: boolean
    messages?: any[]
    task?: any
    sessions?: any[]
    workspaceInfo?: any
    activeSessionId?: string
    rollbackBusy?: boolean
  }>(),
  {
    conversationId: '',
    workspace: '',
    title: '',
    running: false,
    messages: () => [],
    task: null,
    sessions: () => [],
    workspaceInfo: null,
    activeSessionId: '',
    rollbackBusy: false
  }
)

const emit = defineEmits<{
  'open-trace': [payload: { traceId: string }]
  retry: [message: any]
  rollback: [message: any]
  'update-task': [patch: { goal: string; status: string }]
  'select-session': [id: string]
  'create-task': [template: any]
  'open-work': []
}>()

const runs = ref<any[]>([])
const runTotal = ref(0)
const trace = ref<any>(null)
const loading = ref(false)
const editing = ref(false)
const editGoal = ref('')
const editStatus = ref('')
const taskFilter = ref('all')
const httpContext = ref(null)
const { config } = useConfig()
const templateMessage = ref('')
const templateBusy = ref(false)
const backgroundBusy = ref(false)
const backgroundMessage = ref('')

const task = computed(() =>
  deriveAgentTask({
    session: { id: props.conversationId, title: props.title, workspace: props.workspace },
    messages: props.messages,
    running: props.running,
    trace: trace.value,
    taskMeta: normalizeAgentTaskMeta(props.task),
    runTotal: runTotal.value
  })
)

const canRetry = computed(
  () => ['failed', 'cancelled'].includes(task.value.status) && Boolean(task.value.lastAssistant)
)
const rollbackMessage = computed(() =>
  [...props.messages].reverse().find((message) => Array.isArray(message?.fileChanges) && message.fileChanges.length > 0)
)
const canRollback = computed(() => Boolean(rollbackMessage.value))

const statusLabel = computed(() => {
  const labels = {
    draft: t('草稿'),
    ready: t('待运行'),
    running: t('运行中'),
    completed: t('已完成'),
    failed: t('失败'),
    cancelled: t('已取消')
  }
  return labels[task.value.status] || task.value.status
})

const statusOptions = computed(() =>
  [
    ['draft', t('草稿')],
    ['ready', t('待运行')],
    ['completed', t('已完成')],
    ['failed', t('失败')],
    ['cancelled', t('已取消')]
  ].map(([value, label]) => ({ value, label }))
)

function startEdit() {
  editGoal.value = task.value.goal
  editStatus.value = task.value.status === 'running' ? 'ready' : task.value.status
  editing.value = true
}

function saveTask() {
  emit('update-task', { goal: editGoal.value, status: editStatus.value })
  editing.value = false
}

function taskStatusOf(session) {
  const status = session?.task?.status
  return ['draft', 'ready', 'running', 'completed', 'failed', 'cancelled'].includes(status) ? status : 'draft'
}

const databaseConnections = computed(() => {
  const list = config.value?.database?.connections
  return Array.isArray(list) ? list.filter((item) => item && typeof item === 'object') : []
})

const httpCollections = computed(() => {
  const state = httpContext.value?.state || httpContext.value
  return Array.isArray(state?.collections) ? state.collections : []
})

const gitContext = computed(() => {
  const info = props.workspaceInfo
  if (!info?.isGit) return { isGit: false, branch: '', changes: 0 }
  return { isGit: true, branch: info.branch || 'detached', changes: Number(info.changes) || 0 }
})

const filteredTasks = computed(() => {
  return [...(props.sessions || [])]
    .filter((session) => session && session.id)
    .sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0))
    .filter((session) => {
      const status = taskStatusOf(session)
      if (taskFilter.value === 'active') return ['draft', 'ready', 'running'].includes(status)
      if (taskFilter.value === 'completed') return status === 'completed'
      if (taskFilter.value === 'failed') return ['failed', 'cancelled'].includes(status)
      return true
    })
    .slice(0, 8)
})

const taskFilterOptions = computed(() => [
  { value: 'all', label: t('全部任务') },
  { value: 'active', label: t('进行中') },
  { value: 'completed', label: t('已完成') },
  { value: 'failed', label: t('失败/取消') }
])

function taskStatusLabel(status) {
  const labels = {
    draft: t('草稿'),
    ready: t('待运行'),
    running: t('运行中'),
    completed: t('已完成'),
    failed: t('失败'),
    cancelled: t('已取消')
  }
  return labels[status] || status
}

async function loadContext() {
  try {
    const result = await httpStateLoad()
    httpContext.value = result?.success ? result : null
  } catch {
    httpContext.value = null
  }
}

const taskTemplates = computed(() => {
  const list = config.value?.ai?.task_templates
  return Array.isArray(list) ? list : []
})

const taskHistory = computed(() => {
  const history = props.task?.history
  return Array.isArray(history) ? history.slice(-5).reverse() : []
})

async function saveTemplate() {
  const goal = task.value.goal.trim()
  if (!goal) {
    templateMessage.value = t('请先填写任务目标')
    return
  }
  templateBusy.value = true
  templateMessage.value = ''
  const name = (task.value.title || goal).slice(0, 80)
  const next = [
    {
      id: `task-template-${Date.now().toString(36)}`,
      name,
      goal,
      status: task.value.status,
      createdAt: Date.now(),
      updatedAt: Date.now()
    },
    ...taskTemplates.value.filter((item) => item.goal !== goal)
  ].slice(0, 20)
  try {
    const ok = await patchConfig({ ai: { task_templates: next } })
    templateMessage.value = ok ? t('已保存任务模板') : t('保存任务模板失败')
  } catch {
    templateMessage.value = t('保存任务模板失败')
  } finally {
    templateBusy.value = false
  }
}

async function runInBackground() {
  const goal = task.value.goal.trim()
  if (!goal) {
    backgroundMessage.value = t('请先填写任务目标')
    return
  }
  backgroundBusy.value = true
  backgroundMessage.value = ''
  try {
    const result = await agentTaskStart({
      name: (task.value.title || goal.split('\n')[0]).slice(0, 60),
      goal,
      workspace: props.workspace || ''
    })
    backgroundMessage.value = result?.success
      ? result.message || t('已开始在后台运行，结果将写入暂存区与活动时间线')
      : result?.error || t('启动后台任务失败')
  } catch (error) {
    backgroundMessage.value = error?.message || t('启动后台任务失败')
  } finally {
    backgroundBusy.value = false
  }
}

async function removeTemplate(id) {
  const next = taskTemplates.value.filter((item) => item.id !== id)
  await patchConfig({ ai: { task_templates: next } }).catch(() => {})
}

function stepStateLabel(status) {
  const labels = {
    pending: t('未开始'),
    running: t('进行中'),
    done: t('已完成'),
    failed: t('失败'),
    skipped: t('未执行')
  }
  return labels[status] || status
}

let loadTaskSeq = 0
async function loadTask() {
  const seq = ++loadTaskSeq
  const conversationId = props.conversationId
  if (!conversationId) {
    runs.value = []
    runTotal.value = 0
    trace.value = null
    loading.value = false
    return
  }
  const isStale = () => seq !== loadTaskSeq || props.conversationId !== conversationId
  loading.value = true
  try {
    const page = await listRunTraces({ limit: 5, conversationId })
    if (isStale()) return
    const list = Array.isArray(page?.items) ? page.items : []
    runs.value = list
    runTotal.value = Number(page?.total) || list.length
    const latest = list[0]
    if (latest?.id) {
      try {
        const result = await readRunTrace(latest.id)
        if (isStale()) return
        trace.value = result?.success ? result.trace : null
      } catch {
        if (isStale()) return
        trace.value = null
      }
    } else {
      trace.value = null
    }
  } catch {
    if (isStale()) return
    runs.value = []
    runTotal.value = 0
    trace.value = null
  } finally {
    if (seq === loadTaskSeq) loading.value = false
  }
}

watch(
  () => [props.conversationId, props.running],
  () => {
    void loadTask()
  }
)
onMounted(() => {
  void loadTask()
  void loadContext()
})
</script>

<style scoped lang="scss">
.task-panel {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 18px;
}

.task-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.task-heading {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.task-eyebrow,
.task-label {
  color: var(--text-tertiary);
  font-size: var(--font-size-xs);
}

.task-title {
  margin: 0;
  color: var(--text-primary);
  font-size: var(--font-size-lg);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.task-status {
  flex-shrink: 0;
  padding: 3px 8px;
  border-radius: var(--radius-pill);
  background: var(--surface-muted);
  color: var(--text-secondary);
  font-size: var(--font-size-xs);
}

.task-status.is-running {
  background: rgba(var(--accent-rgb), 0.1);
  color: var(--accent-color);
}

.task-status.is-completed {
  background: rgba(var(--success-rgb), 0.1);
  color: var(--success-dark);
}

.task-status.is-failed {
  background: rgba(var(--error-rgb), 0.1);
  color: var(--error-dark);
}

.task-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 12px;
}

.task-card {
  min-width: 0;
  padding: 12px;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  background: var(--surface);
}

.task-card:first-child {
  grid-column: 1 / -1;
}

.task-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.task-goal-input {
  width: 100%;
  margin-top: 6px;
}

.task-edit-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
}

.task-goal {
  margin: 6px 0 10px;
  color: var(--text-primary);
  font-size: var(--font-size-sm);
  line-height: 1.6;
  overflow-wrap: anywhere;
}

.task-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  color: var(--text-tertiary);
  font-size: var(--font-size-xs);
}

.task-steps,
.task-artifacts {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
}

.task-steps li,
.task-artifacts li {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  color: var(--text-secondary);
  font-size: var(--font-size-sm);
}

.task-artifacts li span {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.task-step-dot {
  width: 7px;
  height: 7px;
  flex-shrink: 0;
  border-radius: 50%;
  background: var(--border-strong);
}

.task-steps li.is-done .task-step-dot {
  background: var(--success-color);
}

.task-steps li.is-running .task-step-dot {
  background: var(--accent-color);
}

.task-steps li.is-failed .task-step-dot {
  background: var(--error-color);
}

.task-step-state {
  margin-left: auto;
  color: var(--text-tertiary);
  font-size: var(--font-size-xs);
}

.task-empty {
  margin: 8px 0 0;
  color: var(--text-tertiary);
  font-size: var(--font-size-xs);
}

.task-list-card,
.task-context-card {
  grid-column: 1 / -1;
}

.task-filter {
  width: 150px;
}

.task-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-top: 8px;
}

.task-list-item {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  padding: 6px 8px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-secondary);
  font: inherit;
  font-size: var(--font-size-sm);
  text-align: left;
  cursor: pointer;
}

.task-list-item:hover,
.task-list-item.is-active {
  background: var(--surface-hover);
  color: var(--text-primary);
}

.task-list-dot {
  width: 7px;
  height: 7px;
  flex-shrink: 0;
  border-radius: 50%;
  background: var(--border-strong);
}

.task-list-dot.is-running {
  background: var(--accent-color);
}

.task-list-dot.is-completed {
  background: var(--success-color);
}

.task-list-dot.is-failed {
  background: var(--error-color);
}

.task-list-title {
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.task-list-status {
  margin-left: auto;
  flex-shrink: 0;
  color: var(--text-tertiary);
  font-size: var(--font-size-xs);
}

.task-template-card,
.task-template-message {
  grid-column: 1 / -1;
}

.task-template-message {
  margin: 6px 0 0;
  color: var(--text-tertiary);
  font-size: var(--font-size-xs);
}

.task-template-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: 8px;
}

.task-template-item {
  display: flex;
  align-items: center;
  gap: 4px;
}

.task-template-main {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  flex: 1;
  padding: 6px 8px;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-secondary);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.task-template-main:hover {
  border-color: var(--border-color);
  background: var(--surface-hover);
}

.task-template-main span {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: var(--font-size-sm);
}

.task-template-main small {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  color: var(--text-tertiary);
  font-size: var(--font-size-xs);
}

.task-template-remove {
  flex-shrink: 0;
  padding: 4px;
  border: 0;
  background: transparent;
  color: var(--text-tertiary);
  cursor: pointer;
}

.task-template-remove:hover {
  color: var(--error-color);
}

.task-history {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
}

.task-history li {
  display: flex;
  gap: 8px;
  min-width: 0;
  color: var(--text-secondary);
  font-size: var(--font-size-xs);
}

.task-history li span {
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.task-history li small {
  margin-left: auto;
  flex-shrink: 0;
  color: var(--text-tertiary);
}

.task-context-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
  margin-top: 10px;
}

.task-context-item {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  min-width: 0;
  color: var(--text-tertiary);
}

.task-context-item div {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.task-context-item strong {
  color: var(--text-secondary);
  font-size: var(--font-size-xs);
  font-weight: 600;
}

.task-context-item span {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: var(--font-size-xs);
}

.task-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

@media (max-width: 720px) {
  .task-grid,
  .task-context-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .task-card:first-child {
    grid-column: auto;
  }
}
</style>
