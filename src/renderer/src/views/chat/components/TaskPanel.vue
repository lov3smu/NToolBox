<template>
  <section class="task-panel" :aria-label="t('任务')">
    <header class="task-head">
      <div class="task-heading">
        <span class="task-eyebrow">{{ t('任务') }}</span>
        <h2 class="task-title">{{ task.title || t('未命名任务') }}</h2>
      </div>
      <span class="task-status" :class="`is-${task.status}`">{{ statusLabel }}</span>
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

    <footer class="task-actions">
      <AppButton v-if="task.lastRunId" size="sm" @click="emit('open-trace', { traceId: task.lastRunId })">
        {{ t('查看执行轨迹') }}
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
import { t } from '@/i18n'
import { listRunTraces, readRunTrace } from '@/ipc'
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
    rollbackBusy?: boolean
  }>(),
  { conversationId: '', workspace: '', title: '', running: false, messages: () => [], task: null, rollbackBusy: false }
)

const emit = defineEmits<{
  'open-trace': [payload: { traceId: string }]
  retry: [message: any]
  rollback: [message: any]
  'update-task': [patch: { goal: string; status: string }]
}>()

const runs = ref<any[]>([])
const runTotal = ref(0)
const trace = ref<any>(null)
const loading = ref(false)
const editing = ref(false)
const editGoal = ref('')
const editStatus = ref('')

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

async function loadTask() {
  if (!props.conversationId) {
    runs.value = []
    runTotal.value = 0
    trace.value = null
    return
  }
  loading.value = true
  try {
    const page = await listRunTraces({ limit: 5, conversationId: props.conversationId })
    runs.value = Array.isArray(page?.items) ? page.items : []
    runTotal.value = Number(page?.total) || runs.value.length
    const latest = runs.value[0]
    if (latest?.id) {
      const result = await readRunTrace(latest.id)
      trace.value = result?.success ? result.trace : null
    } else {
      trace.value = null
    }
  } finally {
    loading.value = false
  }
}

watch(
  () => [props.conversationId, props.running],
  () => {
    void loadTask()
  }
)
onMounted(loadTask)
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

.task-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

@media (max-width: 720px) {
  .task-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .task-card:first-child {
    grid-column: auto;
  }
}
</style>
