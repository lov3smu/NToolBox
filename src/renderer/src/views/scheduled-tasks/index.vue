<template>
  <PageLayout tool-path="/scheduled-tasks">
    <template #actions>
      <AppButton size="sm" :disabled="loading" @click="loadTasks">
        <AppIcon name="refresh" />
        {{ loading ? t('加载中...') : t('刷新') }}
      </AppButton>
      <AppButton variant="primary" size="sm" @click="resetForm">{{ t('新建任务') }}</AppButton>
    </template>

    <div class="page-body sched-page">
      <div v-if="errorText" class="sched-error">{{ errorText }}</div>
      <div class="sched-grid">
        <section class="panel sched-list-pane">
          <div class="panel-header">
            <span class="panel-title">{{ t('任务') }}</span>
            <span class="panel-hint">{{ tasks.length }}/{{ SCHEDULE_LIMITS.max }}</span>
          </div>
          <div class="panel-body sched-list">
            <div v-if="!tasks.length" class="sched-empty">
              {{ loading ? t('正在加载任务...') : t('暂无计划任务，右侧可创建第一个任务') }}
            </div>
            <article v-for="task in tasks" :key="task.id" class="sched-task" :class="{ active: form.id === task.id }">
              <div class="sched-task-head">
                <span class="sched-task-name" :title="task.name">{{ task.name }}</span>
                <span :class="['sched-chip', task.enabled ? 'ok' : 'muted']">{{
                  task.enabled ? t('已启用') : t('已停用')
                }}</span>
              </div>
              <div class="sched-task-meta">{{ t(scheduleActionLabel(task)) }} · {{ t(scheduleModeLabel(task)) }}</div>
              <div class="sched-task-meta">{{ t('下次') }} {{ nextRunText(task) }}</div>
              <div class="sched-task-status">
                <span v-if="!task.lastStatus" class="sched-chip muted">{{ t('未运行') }}</span>
                <span v-else :class="['sched-chip', task.lastStatus === 'success' ? 'ok' : 'warn']">
                  {{ task.lastStatus === 'success' ? t('上次成功') : t('上次失败') }}
                </span>
                <span v-if="task.lastRunAt">{{ formatTime(task.lastRunAt) }}</span>
              </div>
              <div v-if="task.lastSummary" class="sched-task-meta">{{ task.lastSummary }}</div>
              <div v-if="task.lastError" class="sched-task-meta is-error">{{ task.lastError }}</div>
              <div class="sched-task-actions">
                <AppButton
                  v-if="task.action === 'agent'"
                  size="sm"
                  :disabled="outputBusyId === task.id"
                  @click="openTaskOutput(task)"
                >
                  {{ t('查看产物') }}
                </AppButton>
                <AppButton size="sm" @click="editTask(task)">{{ t('编辑') }}</AppButton>
                <AppButton size="sm" :disabled="!!runningId || !task.enabled" @click="runTask(task)">
                  {{ runningId === task.id ? t('运行中...') : t('立即运行') }}
                </AppButton>
                <AppButton size="sm" @click="askDelete(task)">{{ t('删除') }}</AppButton>
              </div>
            </article>
          </div>
        </section>

        <section class="panel sched-form-pane">
          <div class="panel-header">
            <span class="panel-title">{{ form.id ? t('编辑任务') : t('新建任务') }}</span>
            <span class="panel-hint">{{ form.id ? t('修改') : t('新') }}</span>
          </div>
          <div class="panel-body sched-form">
            <div class="sched-grid-fields">
              <label class="sched-field">
                <span class="field-label">{{ t('任务名称') }}</span>
                <AppInput v-model="form.name" :placeholder="t('例如：每日健康检查')" :maxlength="60" />
              </label>
              <label class="sched-field">
                <span class="field-label">{{ t('动作') }}</span>
                <AppSelect v-model="form.action" :options="actionOptions" />
              </label>
              <label class="sched-field">
                <span class="field-label">{{ t('调度方式') }}</span>
                <AppSelect v-model="form.mode" :options="modeOptions" />
              </label>
              <label class="sched-field">
                <span class="field-label">
                  {{
                    form.mode === 'interval'
                      ? t('间隔（分钟）')
                      : form.mode === 'daily'
                        ? t('执行时间')
                        : t('Cron 表达式')
                  }}
                </span>
                <AppInput
                  v-if="form.mode === 'interval'"
                  v-model.number="form.intervalMinutes"
                  type="number"
                  min="5"
                  max="10080"
                />
                <AppDateTimePicker v-else-if="form.mode === 'daily'" v-model="form.time" mode="time" />
                <AppInput
                  v-else
                  v-model="form.cronExpression"
                  placeholder="0 9 * * *"
                  spellcheck="false"
                  :maxlength="80"
                />
              </label>
            </div>

            <div v-if="form.mode === 'cron'" class="sched-hint" :class="{ 'is-error': cronPreview.error }">
              {{ cronPreview.text }}
            </div>
            <div class="sched-hint">
              {{ t('计划任务仅在应用运行时执行；应用未运行期间错过的任务会在下次启动后补跑一次。') }}
            </div>

            <div v-if="actionHint" class="sched-hint">{{ actionHint }}</div>

            <div v-if="form.action === 'http'" class="sched-grid-fields">
              <label class="sched-field">
                <span class="field-label">{{ t('请求方法') }}</span>
                <AppSelect v-model="form.method" :options="methodOptions" />
              </label>
              <label class="sched-field">
                <span class="field-label">{{ t('请求地址') }}</span>
                <AppInput v-model="form.url" placeholder="https://api.example.com/health" spellcheck="false" />
              </label>
              <label class="sched-field wide">
                <span class="field-label">{{ t('请求头') }}</span>
                <AppTextarea
                  v-model="form.headers"
                  class="sched-textarea-sm"
                  :placeholder="t('请求头每行一条，格式为「名称: 值」')"
                  spellcheck="false"
                />
              </label>
              <label class="sched-field wide">
                <span class="field-label">{{ t('请求体') }}</span>
                <AppTextarea
                  v-model="form.body"
                  class="sched-textarea-sm"
                  :placeholder="t('GET 与 HEAD 请求不包含请求体')"
                  spellcheck="false"
                />
              </label>
            </div>

            <template v-else-if="form.action === 'ai'">
              <label class="sched-field">
                <span class="field-label">{{ t('AI 提示词') }}</span>
                <AppTextarea
                  v-model="form.prompt"
                  class="sched-textarea"
                  :placeholder="t('例如：将输入内容总结为三条要点，并给出下一步建议')"
                  spellcheck="false"
                />
              </label>
              <label class="sched-field">
                <span class="field-label">{{ t('输入文本（可选）') }}</span>
                <AppTextarea
                  v-model="form.input"
                  class="sched-textarea"
                  :placeholder="t('每次运行都作为上下文提供给 AI，可留空')"
                  spellcheck="false"
                />
              </label>
              <label class="sched-field">
                <span class="field-label">{{ t('输出目录') }}</span>
                <div class="sched-inline">
                  <AppInput v-model="form.directory" :placeholder="defaultDirectory" spellcheck="false" />
                  <AppButton type="button" @click="pickDirectory">{{ t('选择目录') }}</AppButton>
                </div>
              </label>
            </template>

            <template v-else-if="form.action === 'agent'">
              <label class="sched-field">
                <span class="field-label">{{ t('Agent 提示词') }}</span>
                <AppTextarea
                  v-model="form.prompt"
                  class="sched-textarea"
                  :placeholder="t('例如：检查工作区最近改动并生成发布说明')"
                  spellcheck="false"
                />
              </label>
              <label class="sched-field">
                <span class="field-label">{{ t('补充输入（可选）') }}</span>
                <AppTextarea
                  v-model="form.input"
                  class="sched-textarea"
                  :placeholder="t('每次运行附加给 Agent 的上下文，可留空')"
                  spellcheck="false"
                />
              </label>
              <label class="sched-field">
                <span class="field-label">{{ t('工作目录（可选）') }}</span>
                <div class="sched-inline">
                  <AppInput
                    v-model="form.workspace"
                    :placeholder="t('选择 Agent 可操作的工作目录')"
                    spellcheck="false"
                  />
                  <AppButton type="button" @click="pickWorkspace">{{ t('选择目录') }}</AppButton>
                </div>
              </label>
              <div class="sched-grid-fields">
                <label class="sched-field">
                  <span class="field-label">{{ t('审批策略') }}</span>
                  <AppSelect v-model="form.approvalPolicy" :options="policyOptions" />
                </label>
                <label class="sched-field">
                  <span class="field-label">{{ t('最大轮次') }}</span>
                  <AppInput
                    v-model.number="form.maxIterations"
                    type="number"
                    :min="AGENT_TASK_LIMITS.iterationsMin"
                    :max="AGENT_TASK_LIMITS.iterationsMax"
                  />
                </label>
                <label class="sched-field">
                  <span class="field-label">{{ t('超时上限（分钟）') }}</span>
                  <AppInput
                    v-model.number="form.timeoutMinutes"
                    type="number"
                    :min="AGENT_TASK_LIMITS.timeoutMin"
                    :max="AGENT_TASK_LIMITS.timeoutMax"
                  />
                </label>
                <label class="sched-field">
                  <span class="field-label">{{ t('失败重试次数') }}</span>
                  <AppInput v-model.number="form.retries" type="number" min="0" :max="AGENT_TASK_LIMITS.retriesMax" />
                </label>
              </div>
              <div class="sched-hint">
                {{ t('后台运行无人值守：需要审批的写操作会被自动拒绝，确需写入请将审批策略设为「自动执行」。') }}
              </div>
              <label class="sched-toggle">
                <AppCheckbox v-model="form.useContext" />
                {{ t('携带上次运行摘要续跑') }}
              </label>
              <label class="sched-toggle">
                <AppCheckbox v-model="form.saveStaging" />
                {{ t('结果写入暂存区与活动时间线') }}
              </label>
            </template>

            <template v-else-if="form.action === 'recipe'">
              <div class="sched-section">
                <span class="sched-section-title">{{ t('Recipe 步骤') }}</span>
                <RecipeStepsEditor v-model="form.steps" />
              </div>
              <label class="sched-field">
                <span class="field-label">{{ t('输入文本') }}</span>
                <AppTextarea
                  v-model="form.input"
                  class="sched-textarea"
                  :placeholder="t('每次运行都使用这段文本作为输入')"
                  spellcheck="false"
                />
              </label>
              <label class="sched-field">
                <span class="field-label">{{ t('输出目录') }}</span>
                <div class="sched-inline">
                  <AppInput v-model="form.directory" :placeholder="defaultDirectory" spellcheck="false" />
                  <AppButton type="button" @click="pickDirectory">{{ t('选择目录') }}</AppButton>
                </div>
              </label>
            </template>

            <label class="sched-toggle">
              <AppCheckbox v-model="form.enabled" />
              {{ t('启用任务（关闭后不会自动执行）') }}
            </label>

            <div class="sched-form-actions">
              <AppButton @click="resetForm">{{ t('清空表单') }}</AppButton>
              <AppButton variant="primary" :disabled="saving" @click="saveTask">
                {{ saving ? t('保存中...') : form.id ? t('保存修改') : t('创建任务') }}
              </AppButton>
            </div>
          </div>
        </section>
      </div>
    </div>

    <MessageDialog
      :visible="deleteVisible"
      type="confirm"
      :title="t('删除任务')"
      :message="t('将删除计划任务「{p0}」，此操作无法撤销。', { p0: pendingTask?.name || '' })"
      @confirm="confirmDelete"
      @cancel="deleteVisible = false"
      @close="deleteVisible = false"
    />
  </PageLayout>
</template>

<script setup lang="ts">
defineOptions({ name: 'ScheduledTasks' })
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import {
  PageLayout,
  MessageDialog,
  RecipeStepsEditor,
  AppButton,
  AppIcon,
  AppCheckbox,
  AppDateTimePicker,
  AppInput,
  AppSelect,
  AppTextarea
} from '@/components'
import { openWorkOutput, useToast } from '@/composables'
import { t } from '@/i18n'
import { toIpcPayload } from '@shared/ipcPayload'
import {
  selectDirectory,
  scheduledTasksDelete,
  scheduledTasksList,
  scheduledTasksRun,
  scheduledTasksSave,
  workOutputsList
} from '@/ipc'
import { HTTP_METHODS } from '@shared/httpClient'
import { TOOL_POLICY_OPTIONS } from '@shared/aiBehavior'
import { createRecipeStep } from '@shared/recipes'
import {
  AGENT_TASK_LIMITS,
  cronNextRun,
  normalizeScheduledTask,
  parseCronExpression,
  SCHEDULE_ACTIONS,
  SCHEDULE_LIMITS,
  SCHEDULE_MODES,
  scheduleActionLabel,
  scheduledTaskNextRun,
  scheduleModeLabel
} from '@shared/taskSchedule'

const { showSuccess, showError, showWarning } = useToast()

const tasks = ref([])
const loading = ref(false)
const saving = ref(false)
const runningId = ref('')
const outputBusyId = ref('')
const errorText = ref('')
const defaultDirectory = ref('')
const deleteVisible = ref(false)
const pendingTask = ref(null)
const form = ref(blankForm())

const actionOptions = SCHEDULE_ACTIONS.map((item) => ({
  value: item.value,
  label: t(item.label),
  description: t(item.hint)
}))
const modeOptions = SCHEDULE_MODES.map((item) => ({ value: item.value, label: t(item.label) }))
const methodOptions = HTTP_METHODS.map((method) => ({ value: method, label: method }))
const policyOptions = TOOL_POLICY_OPTIONS.map((item) => ({ value: item.value, label: t(item.label) }))

const actionHint = computed(() => {
  if (form.value.action === 'clipboard-clear') return t('无需额外配置，到点自动清空剪贴板历史。')
  if (form.value.action === 'recipe') return t('到点按步骤处理输入文本，结果写入文件名带时间戳的 txt。')
  if (form.value.action === 'ai') return t('到点使用当前 AI 模型执行提示词，结果写入文件名带时间戳的 Markdown 文件。')
  if (form.value.action === 'agent') return t('到点以 Agent 模式后台调用工具执行任务，结果写入暂存区并记录活动时间线。')
  return ''
})

const cronPreview = computed(() => {
  if (form.value.mode !== 'cron') return { text: '', error: false }
  const parsed = parseCronExpression(form.value.cronExpression)
  if (!parsed.ok) {
    return { text: t('Cron 表达式无效：{p0}', { p0: t(parsed.error, parsed.params) }), error: true }
  }
  const next = cronNextRun(parsed, Date.now())
  return {
    text: next ? t('表达式有效，下次运行：{p0}', { p0: formatTime(next) }) : t('表达式有效'),
    error: false
  }
})

function blankForm() {
  return {
    id: '',
    name: '',
    action: 'http',
    method: 'GET',
    url: '',
    headers: 'Accept: */*',
    body: '',
    steps: [createRecipeStep('codec')],
    input: '',
    prompt: '',
    directory: '',
    workspace: '',
    approvalPolicy: 'all',
    maxIterations: AGENT_TASK_LIMITS.iterationsDefault,
    timeoutMinutes: AGENT_TASK_LIMITS.timeoutDefault,
    retries: 0,
    useContext: true,
    saveStaging: true,
    mode: 'interval',
    intervalMinutes: 60,
    time: '09:00',
    cronExpression: '0 9 * * *',
    enabled: true
  }
}

function fillForm(task) {
  const normalized = normalizeScheduledTask({ ...blankForm(), ...task })
  form.value = {
    ...normalized,
    steps: normalized.steps.length ? normalized.steps.map((step) => ({ ...step })) : [createRecipeStep('codec')]
  }
}

async function openTaskOutput(task) {
  if (!task?.id) return
  outputBusyId.value = task.id
  try {
    const result = await workOutputsList({ source: 'agent-task', sourceId: task.id, limit: 1 })
    const output = Array.isArray(result?.items) ? result.items[0] : null
    if (!output?.id) {
      showWarning(t('暂无运行产物'))
      return
    }
    openWorkOutput(output.id)
  } catch {
    showError(t('读取运行产物失败'))
  } finally {
    outputBusyId.value = ''
  }
}

function resetForm() {
  form.value = blankForm()
}

function editTask(task) {
  fillForm(task)
}

const route = useRoute()

function applyRouteTask() {
  const id = typeof route.query.task === 'string' ? route.query.task : ''
  if (!id) return
  const task = tasks.value.find((item) => item.id === id)
  if (task) editTask(task)
}

async function loadTasks() {
  loading.value = true
  errorText.value = ''
  const result = await scheduledTasksList()
  loading.value = false
  if (!result?.success) {
    errorText.value = result?.error || t('加载计划任务失败')
    return
  }
  tasks.value = Array.isArray(result.tasks) ? result.tasks : []
  defaultDirectory.value = result.defaultDirectory || ''
  applyRouteTask()
}

async function saveTask() {
  if (saving.value) return
  saving.value = true
  const result = await scheduledTasksSave(toIpcPayload({ ...form.value }))
  saving.value = false
  if (!result?.success) {
    showWarning(result?.error || t('保存任务失败'))
    return
  }
  tasks.value = Array.isArray(result.tasks) ? result.tasks : []
  if (result.task) fillForm(result.task)
  showSuccess(t('任务已保存'))
}

async function runTask(task) {
  if (runningId.value) return
  runningId.value = task.id
  const result = await scheduledTasksRun(task.id)
  runningId.value = ''
  if (Array.isArray(result?.tasks)) tasks.value = result.tasks
  if (result?.success) showSuccess(result.summary || t('任务已完成'))
  else showError(result?.error || t('任务执行失败'))
}

function askDelete(task) {
  pendingTask.value = task
  deleteVisible.value = true
}

async function confirmDelete() {
  deleteVisible.value = false
  const task = pendingTask.value
  pendingTask.value = null
  if (!task) return
  const result = await scheduledTasksDelete(task.id)
  if (!result?.success) {
    showWarning(result?.error || t('删除计划任务失败'))
    return
  }
  tasks.value = Array.isArray(result.tasks) ? result.tasks : []
  if (form.value.id === task.id) resetForm()
  showSuccess(t('已删除计划任务「{p0}」', { p0: task.name }))
}

async function pickDirectory() {
  const directory = await selectDirectory()
  if (directory) form.value.directory = directory
}

async function pickWorkspace() {
  const directory = await selectDirectory()
  if (directory) form.value.workspace = directory
}

function nextRunText(task) {
  if (!task.enabled) return '—'
  const timestamp = scheduledTaskNextRun(task)
  return timestamp ? formatTime(timestamp) : '—'
}

function formatTime(timestamp) {
  if (!timestamp) return ''
  const date = new Date(timestamp)
  const pad = (value) => String(value).padStart(2, '0')
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

onMounted(loadTasks)
watch(() => route.query.task, applyRouteTask)
</script>

<style scoped lang="scss">
.sched-page {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.sched-error {
  padding: 8px 10px;
  border: 1px solid rgba(var(--error-rgb), 0.25);
  border-radius: var(--radius-sm);
  background: rgba(var(--error-rgb), 0.08);
  color: var(--error-color);
  font-size: var(--font-size-dense);
}

.sched-grid {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(300px, 380px) minmax(0, 1fr);
  gap: 12px;
  align-items: stretch;
}

.sched-grid > .panel {
  margin-top: 0;
}

.sched-list-pane,
.sched-form-pane {
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.sched-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.sched-empty {
  padding: 24px 12px;
  color: var(--text-tertiary);
  font-size: var(--font-size-dense);
  text-align: center;
}

.sched-task {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 12px;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  background: var(--surface);
}

.sched-task.active {
  border-color: var(--accent-color);
  background: var(--surface-hover);
}

.sched-task-head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.sched-task-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  color: var(--text-primary);
  font-size: var(--font-size-dense);
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sched-task-meta {
  color: var(--text-secondary);
  font-size: var(--font-size-xs);
  line-height: 1.5;
  word-break: break-word;
}

.sched-task-meta.is-error {
  color: var(--error-dark);
}

.sched-task-status {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--text-tertiary);
  font-size: var(--font-size-xs);
}

.sched-chip {
  padding: 1px 7px;
  border-radius: var(--radius-pill);
  font-size: var(--font-size-xs);
  white-space: nowrap;
}

.sched-chip.ok {
  border: 1px solid rgba(var(--success-rgb), 0.35);
  background: rgba(var(--success-rgb), 0.12);
  color: var(--success-dark);
}

.sched-chip.warn {
  border: 1px solid rgba(var(--warning-rgb), 0.4);
  background: rgba(var(--warning-rgb), 0.12);
  color: var(--warning-dark);
}

.sched-chip.muted {
  border: 1px solid var(--border-color);
  background: var(--surface-muted);
  color: var(--text-tertiary);
}

.sched-task-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 2px;
}

.sched-form {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.sched-grid-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.sched-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.sched-field.wide {
  grid-column: 1 / -1;
}

.sched-hint {
  padding: 6px 10px;
  border-radius: var(--radius-sm);
  background: var(--surface-muted);
  color: var(--text-tertiary);
  font-size: var(--font-size-xs);
}

.sched-hint.is-error {
  background: rgba(var(--error-rgb), 0.08);
  color: var(--error-color);
}

.sched-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.sched-section-title {
  color: var(--text-secondary);
  font-size: var(--font-size-xs);
}

.sched-textarea {
  min-height: 110px;
  font-family: var(--font-mono);
}

.sched-textarea-sm {
  min-height: 72px;
  font-family: var(--font-mono);
}

.sched-inline {
  display: flex;
  align-items: center;
  gap: 8px;
}

.sched-inline > :first-child {
  flex: 1;
  min-width: 0;
}

.sched-toggle {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--text-secondary);
  font-size: var(--font-size-dense);
}

.sched-form-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  margin-top: auto;
}

@media (max-width: 1000px) {
  .sched-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .sched-list {
    max-height: 320px;
  }
}

@media (max-width: 720px) {
  .sched-grid-fields {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
