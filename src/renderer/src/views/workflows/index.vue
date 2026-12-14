<template>
  <PageLayout tool-path="/workflows">
    <template #actions>
      <AppButton size="sm" :disabled="loading" @click="loadState()">
        <AppIcon name="refresh" />
        {{ loading ? t('加载中...') : t('刷新') }}
      </AppButton>
      <AppButton variant="primary" size="sm" @click="resetForm">{{ t('新建工作流') }}</AppButton>
    </template>

    <div class="page-body wf-page">
      <div v-if="errorText" class="wf-error">{{ errorText }}</div>

      <div class="wf-grid">
        <section class="panel wf-list-pane">
          <div class="panel-header">
            <span class="panel-title">{{ t('工作流列表') }}</span>
            <span class="panel-hint">{{ workflows.length }}/{{ WORKFLOW_LIMITS.maxWorkflows }}</span>
          </div>
          <div class="panel-body wf-list">
            <div v-if="!workflows.length" class="wf-empty">
              {{ loading ? t('正在加载工作流...') : t('暂无工作流，右侧可从模板或空白创建') }}
            </div>
            <article
              v-for="workflow in workflows"
              :key="workflow.id"
              class="wf-item"
              :class="{ active: form.id === workflow.id && isPersisted }"
            >
              <div class="wf-item-head">
                <span class="wf-item-name" :title="workflow.name">{{ workflow.name }}</span>
                <span :class="['wf-chip', workflow.enabled ? 'ok' : 'muted']">
                  {{ workflow.enabled ? t('已启用') : t('已停用') }}
                </span>
              </div>
              <div class="wf-item-meta">
                {{ t('{count} 个节点', { count: workflow.nodes?.length || 0 }) }} ·
                {{ formatTime(workflow.updatedAt) }}
              </div>
              <div v-if="workflow.description" class="wf-item-desc">{{ workflow.description }}</div>
              <div class="wf-item-actions">
                <AppButton size="sm" @click="loadWorkflow(workflow)">{{ t('编辑') }}</AppButton>
              </div>
            </article>
          </div>
        </section>

        <section class="panel wf-form-pane">
          <div class="panel-header">
            <span class="panel-title">{{ isPersisted ? t('编辑工作流') : t('新建工作流') }}</span>
            <span class="panel-hint">{{ isPersisted ? t('已保存') : t('未保存') }}</span>
            <AppButton v-if="isPersisted" size="sm" variant="danger" @click="deleteVisible = true">
              {{ t('删除') }}
            </AppButton>
          </div>
          <div class="panel-body wf-form">
            <div v-if="showGuide" class="wf-guide">
              <div class="wf-guide-head">{{ t('从模板开始或直接配置节点') }}</div>
              <p class="wf-guide-desc">
                {{ t('工作流按节点依赖顺序执行，支持条件、重试、超时与运行记录。') }}
              </p>
              <div class="wf-templates">
                <button
                  v-for="template in WORKFLOW_TEMPLATES"
                  :key="template.id"
                  type="button"
                  class="wf-template"
                  @click="applyTemplate(template)"
                >
                  <span class="wf-template-name">{{ t(template.name) }}</span>
                  <span class="wf-template-desc">{{ t(template.description) }}</span>
                </button>
              </div>
            </div>

            <div class="wf-grid-fields">
              <label class="wf-field">
                <span class="field-label">{{ t('工作流名称') }}</span>
                <AppInput
                  v-model="form.name"
                  :placeholder="t('例如：每日发布摘要')"
                  :maxlength="WORKFLOW_LIMITS.nameLength"
                />
              </label>
              <label class="wf-field">
                <span class="field-label">{{ t('描述（可选）') }}</span>
                <AppInput
                  v-model="form.description"
                  :placeholder="t('说明工作流的用途')"
                  :maxlength="WORKFLOW_LIMITS.descriptionLength"
                />
              </label>
            </div>

            <div class="wf-toggle">
              <AppSwitch v-model="form.enabled" />
              {{ t('启用工作流（停用后不可运行）') }}
            </div>

            <div class="wf-nodes-head">
              <span class="wf-nodes-title"
                >{{ t('节点') }}（{{ form.nodes.length }}/{{ WORKFLOW_LIMITS.maxNodes }}）</span
              >
              <AppButton size="sm" :disabled="form.nodes.length >= WORKFLOW_LIMITS.maxNodes" @click="addNode">
                <AppIcon name="plus" />
                {{ t('添加节点') }}
              </AppButton>
            </div>

            <div v-if="!form.nodes.length" class="wf-empty">{{ t('还没有节点，点击上方按钮添加') }}</div>

            <div v-for="(node, index) in form.nodes" :key="`${index}-${node.id}`" class="wf-node">
              <div class="wf-node-head">
                <span class="wf-node-index">#{{ Number(index) + 1 }}</span>
                <span class="wf-node-title">{{ node.title || node.id || t('未命名节点') }}</span>
                <AppButton size="sm" variant="danger" @click="removeNode(index)">
                  <AppIcon name="trash" />
                  {{ t('移除') }}
                </AppButton>
              </div>

              <div class="wf-node-grid">
                <label class="wf-field">
                  <span class="field-label">{{ t('节点 ID') }}</span>
                  <AppInput
                    v-model="node.id"
                    :placeholder="t('例如：summary')"
                    :maxlength="WORKFLOW_LIMITS.nodeIdLength"
                    mono
                    spellcheck="false"
                  />
                </label>
                <label class="wf-field">
                  <span class="field-label">{{ t('节点名称') }}</span>
                  <AppInput
                    v-model="node.title"
                    :placeholder="t('例如：生成摘要')"
                    :maxlength="WORKFLOW_LIMITS.nodeTitleLength"
                  />
                </label>
                <label class="wf-field">
                  <span class="field-label">{{ t('节点类型') }}</span>
                  <AppSelect
                    :model-value="node.type"
                    :options="nodeTypeOptions"
                    @update:model-value="(value) => changeNodeType(node, value)"
                  />
                </label>
                <label class="wf-field">
                  <span class="field-label">{{ t('依赖节点 ID（逗号分隔）') }}</span>
                  <AppInput
                    v-model="node.dependsOnText"
                    :placeholder="dependencyPlaceholder(node)"
                    mono
                    spellcheck="false"
                  />
                </label>
                <label class="wf-field">
                  <span class="field-label">{{ t('重试次数') }}</span>
                  <AppInput v-model.number="node.retries" type="number" min="0" :max="WORKFLOW_LIMITS.maxRetries" />
                </label>
                <label class="wf-field">
                  <span class="field-label">{{ t('超时（秒）') }}</span>
                  <AppInput
                    v-model.number="node.timeoutSec"
                    type="number"
                    :min="WORKFLOW_LIMITS.minTimeoutSec"
                    :max="WORKFLOW_LIMITS.maxTimeoutSec"
                  />
                </label>
              </div>

              <label class="wf-field">
                <span class="field-label">{{ t('输入模板（可选）') }}</span>
                <AppTextarea
                  v-model="node.inputTemplate"
                  class="wf-textarea-sm"
                  :placeholder="inputTemplatePlaceholder"
                  spellcheck="false"
                />
                <span class="wf-field-hint">{{ templateHint }}</span>
              </label>

              <div class="wf-when">
                <label class="wf-field">
                  <span class="field-label">{{ t('条件执行（可选）') }}</span>
                  <AppSelect v-model="node.whenNodeId" :options="whenNodeOptions(node)" />
                </label>
                <label class="wf-field">
                  <span class="field-label">{{ t('输出等于') }}</span>
                  <AppInput v-model="node.whenEquals" :placeholder="t('留空表示不判断相等')" spellcheck="false" />
                </label>
                <label class="wf-field">
                  <span class="field-label">{{ t('输出不等于') }}</span>
                  <AppInput v-model="node.whenNotEquals" :placeholder="t('留空表示不判断不等')" spellcheck="false" />
                </label>
              </div>

              <template v-if="node.type === 'recipe'">
                <div class="wf-node-grid">
                  <label class="wf-field">
                    <span class="field-label">{{ t('Recipe 来源') }}</span>
                    <AppSelect v-model="node.recipeSource" :options="recipeSourceOptions" />
                  </label>
                  <label v-if="node.recipeSource === 'saved'" class="wf-field">
                    <span class="field-label">{{ t('选择 Recipe') }}</span>
                    <AppSelect
                      v-model="node.config.recipeId"
                      :options="recipeOptions"
                      :placeholder="t('请选择 Recipe')"
                    />
                  </label>
                </div>
                <div v-if="node.recipeSource === 'saved' && !recipeOptions.length" class="wf-field-hint is-warn">
                  {{ t('暂无可用 Recipe，请先在链式 Recipe 页面创建。') }}
                  <button type="button" class="wf-link" @click="openRecipes">{{ t('打开链式 Recipe') }}</button>
                </div>
                <label v-else-if="node.recipeSource === 'inline'" class="wf-field">
                  <span class="field-label">{{ t('自定义步骤（JSON 数组）') }}</span>
                  <AppTextarea
                    v-model="node.stepsText"
                    class="wf-textarea-mono"
                    :placeholder="stepsPlaceholder"
                    spellcheck="false"
                  />
                  <span class="wf-field-hint">
                    {{ t('支持 Recipe 步骤类型（text、regex、json、ai 等），保存前会校验。') }}
                  </span>
                </label>
              </template>

              <template v-else-if="node.type === 'ai'">
                <label class="wf-field">
                  <span class="field-label">{{ t('提示词') }}</span>
                  <AppTextarea
                    v-model="node.config.prompt"
                    class="wf-textarea"
                    :placeholder="t('例如：把输入内容总结为 5 条要点')"
                    spellcheck="false"
                  />
                </label>
                <span class="wf-field-hint">{{ aiHint }}</span>
              </template>

              <template v-else-if="node.type === 'http'">
                <div class="wf-node-grid">
                  <label class="wf-field">
                    <span class="field-label">{{ t('请求方法') }}</span>
                    <AppSelect v-model="node.config.method" :options="methodOptions" />
                  </label>
                  <label class="wf-field">
                    <span class="field-label">{{ t('请求地址') }}</span>
                    <AppInput v-model="node.config.url" placeholder="https://api.example.com/hook" spellcheck="false" />
                  </label>
                </div>
                <label class="wf-field">
                  <span class="field-label">{{ t('请求头') }}</span>
                  <AppTextarea
                    v-model="node.config.headersText"
                    class="wf-textarea-sm"
                    :placeholder="t('请求头每行一条，格式为「名称: 值」')"
                    spellcheck="false"
                  />
                </label>
                <label class="wf-field">
                  <span class="field-label">{{ t('请求体') }}</span>
                  <AppTextarea
                    v-model="node.config.body"
                    class="wf-textarea-sm"
                    :placeholder="t('GET 与 HEAD 请求不包含请求体')"
                    spellcheck="false"
                  />
                </label>
                <span class="wf-field-hint">{{ templateHint }}</span>
              </template>

              <template v-else-if="node.type === 'agent'">
                <label class="wf-field">
                  <span class="field-label">{{ t('Agent 提示词') }}</span>
                  <AppTextarea
                    v-model="node.config.prompt"
                    class="wf-textarea"
                    :placeholder="t('例如：检查工作区并整理关键结论')"
                    spellcheck="false"
                  />
                </label>
                <div class="wf-node-grid">
                  <label class="wf-field">
                    <span class="field-label">{{ t('审批策略') }}</span>
                    <AppSelect v-model="node.config.approvalPolicy" :options="approvalOptions" />
                  </label>
                  <label class="wf-field">
                    <span class="field-label">{{ t('最大轮次') }}</span>
                    <AppInput v-model.number="node.config.maxIterations" type="number" min="1" max="12" />
                  </label>
                </div>
                <span class="wf-field-hint">
                  {{ t('工作流内 Agent 节点没有交互审批通道，写操作会按审批策略被拒绝。') }}
                </span>
              </template>

              <template v-else-if="node.type === 'condition'">
                <div class="wf-node-grid">
                  <label class="wf-field">
                    <span class="field-label">{{ t('条件运算符') }}</span>
                    <AppSelect v-model="node.config.operator" :options="operatorOptions" />
                  </label>
                  <label class="wf-field">
                    <span class="field-label">{{ t('比较值') }}</span>
                    <AppInput
                      v-model="node.config.value"
                      :placeholder="t('例如：urgent 或正则表达式')"
                      spellcheck="false"
                    />
                  </label>
                </div>
                <span class="wf-field-hint">
                  {{ t('对节点输入文本执行条件判断，成功时输出 true 或 false。') }}
                </span>
              </template>
            </div>

            <div class="wf-form-actions">
              <AppButton @click="resetForm">{{ t('新建空白') }}</AppButton>
              <AppButton variant="primary" :disabled="saving" @click="saveCurrent">
                {{ saving ? t('保存中...') : isPersisted ? t('保存修改') : t('保存工作流') }}
              </AppButton>
            </div>
          </div>
        </section>
      </div>

      <section class="panel wf-runtime">
        <div class="panel-header">
          <span class="panel-title">{{ t('运行与记录') }}</span>
          <span class="panel-hint">{{ t('保留最近 {p0} 条运行记录', { p0: WORKFLOW_LIMITS.runRetention }) }}</span>
          <AppButton size="sm" :disabled="!runs.length" @click="clearVisible = true">
            {{ t('清空记录') }}
          </AppButton>
        </div>
        <div class="panel-body wf-runtime-body">
          <div class="wf-run-pane">
            <div class="wf-run-controls">
              <div class="wf-run-title">
                {{ isPersisted ? form.name || t('未命名工作流') : t('请先保存工作流再运行') }}
              </div>
              <label class="wf-field">
                <span class="field-label">{{ t('运行输入（可选）') }}</span>
                <AppTextarea
                  v-model="runInput"
                  class="wf-textarea-sm"
                  :placeholder="t('输入文本会传递给起始节点')"
                  spellcheck="false"
                />
              </label>
              <label class="wf-field">
                <span class="field-label">{{ t('Agent 工作目录（可选）') }}</span>
                <div class="wf-path-row">
                  <AppInput
                    v-model="runWorkspace"
                    :placeholder="t('仅 Agent 节点需要，绝对路径')"
                    spellcheck="false"
                    mono
                  />
                  <AppButton size="sm" @click="pickWorkspace">{{ t('选择目录') }}</AppButton>
                </div>
              </label>
              <div class="wf-run-actions">
                <AppButton
                  variant="primary"
                  size="sm"
                  :disabled="running || !isPersisted || !form.enabled"
                  @click="executeRun"
                >
                  <AppIcon name="play" />
                  {{ running ? t('运行中...') : t('运行工作流') }}
                </AppButton>
                <AppButton v-if="running" size="sm" variant="warning" :disabled="!activeRunId" @click="cancelRun">
                  <AppIcon name="stop" />
                  {{ activeRunId ? t('取消运行') : t('准备运行...') }}
                </AppButton>
                <span v-if="!form.enabled" class="wf-field-hint">{{ t('工作流已停用，启用后才能运行。') }}</span>
              </div>
            </div>

            <div class="wf-run-list-wrap">
              <div class="wf-run-list-title">{{ t('运行历史') }}</div>
              <div v-if="!runs.length" class="wf-empty">{{ t('暂无运行记录') }}</div>
              <div class="wf-run-list">
                <button
                  v-for="run in runs"
                  :key="run.id"
                  type="button"
                  class="wf-run-item"
                  :class="{ active: selectedRunId === run.id }"
                  @click="selectedRunId = run.id"
                >
                  <span :class="['wf-chip', runStatusClass(run.status)]">
                    {{ t(runStatusLabel(run.status)) }}
                  </span>
                  <span class="wf-run-name">{{ run.workflowName || run.workflowId }}</span>
                  <span class="wf-run-meta">{{ formatTime(run.startedAt || run.createdAt) }}</span>
                  <span v-if="run.durationMs" class="wf-run-meta">{{ run.durationMs }} ms</span>
                  <span v-if="run.error" class="wf-run-error" :title="run.error">{{ run.error }}</span>
                </button>
              </div>
            </div>

            <div class="wf-run-detail">
              <div class="wf-run-list-title">{{ t('运行详情') }}</div>
              <div v-if="!selectedRun" class="wf-empty">{{ t('选择一条运行记录查看各节点输出') }}</div>
              <template v-else>
                <div class="wf-detail-head">
                  <span :class="['wf-chip', runStatusClass(selectedRun.status)]">
                    {{ t(runStatusLabel(selectedRun.status)) }}
                  </span>
                  <span class="wf-run-name">{{ selectedRun.workflowName || selectedRun.workflowId }}</span>
                  <span class="wf-run-meta">{{ formatTime(selectedRun.startedAt || selectedRun.createdAt) }}</span>
                </div>
                <div v-if="selectedRun.error" class="wf-detail-error">{{ selectedRun.error }}</div>
                <div v-if="selectedRun.input" class="wf-detail-block">
                  <div class="wf-detail-label">{{ t('输入') }}</div>
                  <pre class="wf-detail-pre">{{ selectedRun.input }}</pre>
                </div>
                <div v-if="!runNodeEntries.length" class="wf-empty">{{ t('该运行尚未产生节点结果') }}</div>
                <div v-for="entry in runNodeEntries" :key="entry.nodeId" class="wf-node-result">
                  <div class="wf-node-result-head">
                    <span :class="['wf-chip', nodeStatusClass(entry.status)]">
                      {{ t(nodeStatusLabel(entry.status)) }}
                    </span>
                    <span class="wf-node-result-title">{{ entry.title || entry.nodeId }}</span>
                    <span class="wf-run-meta">{{ t(WORKFLOW_NODE_TYPE_LABELS[entry.type] || entry.type) }}</span>
                    <span v-if="entry.attempts > 1" class="wf-run-meta">
                      {{ t('尝试 {count} 次', { count: entry.attempts }) }}
                    </span>
                    <span v-if="entry.durationMs" class="wf-run-meta">{{ entry.durationMs }} ms</span>
                  </div>
                  <pre v-if="entry.output" class="wf-detail-pre">{{ entry.output }}</pre>
                  <div v-if="entry.error" class="wf-detail-error">{{ entry.error }}</div>
                </div>
              </template>
            </div>
          </div>
        </div>
      </section>
    </div>

    <MessageDialog
      :visible="deleteVisible"
      type="confirm"
      :title="t('删除工作流')"
      :message="t('将删除工作流「{p0}」，此操作无法撤销。', { p0: form.name || form.id })"
      @confirm="confirmDelete"
      @cancel="deleteVisible = false"
      @close="deleteVisible = false"
    />

    <MessageDialog
      :visible="clearVisible"
      type="confirm"
      :title="t('清空运行记录')"
      :message="t('将删除所有已完成的运行记录，此操作无法撤销。')"
      @confirm="confirmClear"
      @cancel="clearVisible = false"
      @close="clearVisible = false"
    />
  </PageLayout>
</template>

<script setup lang="ts">
defineOptions({ name: 'Workflows' })
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import {
  PageLayout,
  MessageDialog,
  AppButton,
  AppIcon,
  AppInput,
  AppSelect,
  AppSwitch,
  AppTextarea
} from '@/components'
import { useConfig, useToast } from '@/composables'
import { t } from '@/i18n'
import {
  selectDirectory,
  workflowDelete,
  workflowList,
  workflowRun,
  workflowRunCancel,
  workflowRunClear,
  workflowRunList,
  workflowSave
} from '@/ipc'
import { HTTP_METHODS } from '@shared/httpClient'
import { normalizeRecipes } from '@shared/recipes'
import {
  WORKFLOW_APPROVAL_POLICIES,
  WORKFLOW_CONDITION_OPERATORS,
  WORKFLOW_LIMITS,
  WORKFLOW_NODE_TYPES,
  WORKFLOW_NODE_TYPE_LABELS,
  WORKFLOW_TEMPLATES,
  createWorkflowNode,
  normalizeWorkflow
} from '@shared/workflow'

const { config } = useConfig()
const { showSuccess, showWarning } = useToast()

const NODE_TYPE_LABEL_KEYS = {
  recipe: 'Recipe',
  ai: 'AI',
  http: 'HTTP',
  agent: 'Agent',
  condition: '条件'
}

const OPERATOR_LABEL_KEYS = {
  contains: '包含',
  'not-contains': '不包含',
  equals: '等于',
  'not-equals': '不等于',
  empty: '为空',
  'not-empty': '不为空',
  regex: '正则匹配'
}

const POLICY_LABEL_KEYS = {
  all: '全部需要审批',
  'high-risk': '高风险写操作需审批',
  auto: '自动执行（无交互审批）'
}

const RUN_STATUS_KEYS = {
  pending: '排队中',
  running: '执行中',
  success: '成功',
  error: '失败',
  cancelled: '已取消'
}

const NODE_STATUS_KEYS = {
  pending: '排队中',
  running: '执行中',
  success: '成功',
  error: '失败',
  skipped: '已跳过'
}

const DEFAULT_RECIPE_STEPS = '[{"type":"text","operation":"collapse-spaces"}]'

const workflows = ref<any[]>([])
const runs = ref<any[]>([])
const loading = ref(false)
const saving = ref(false)
const running = ref(false)
const activeRunId = ref('')
const selectedRunId = ref('')
const errorText = ref('')
const deleteVisible = ref(false)
const clearVisible = ref(false)
const runInput = ref('')
const runWorkspace = ref('')
const form = ref(createBlankForm())
let pollTimer: any = null

const nodeTypeOptions = WORKFLOW_NODE_TYPES.map((type) => ({
  value: type,
  label: t(NODE_TYPE_LABEL_KEYS[type] || type)
}))
const operatorOptions = WORKFLOW_CONDITION_OPERATORS.map((operator) => ({
  value: operator,
  label: t(OPERATOR_LABEL_KEYS[operator] || operator)
}))
const approvalOptions = WORKFLOW_APPROVAL_POLICIES.map((policy) => ({
  value: policy,
  label: t(POLICY_LABEL_KEYS[policy] || policy)
}))
const recipeSourceOptions = [
  { value: 'saved', label: t('选择已保存的 Recipe') },
  { value: 'inline', label: t('自定义步骤 JSON') }
]
const methodOptions = HTTP_METHODS.map((method) => ({ value: method, label: method }))

const recipeOptions = computed(() =>
  normalizeRecipes(config.value?.recipes).map((recipe) => ({
    value: recipe.id,
    label: recipe.name || recipe.id,
    description: t('{p0} 个步骤', { p0: recipe.steps.length })
  }))
)

const templateHint = computed(() => t('支持 {{input}}、{{prev}}、{{node.<id>}}、{{result.<id>}} 模板变量。'))
const inputTemplatePlaceholder = computed(() => t('留空时使用依赖节点输出或工作流输入'))
const stepsPlaceholder = computed(() => t('例如：[{"type":"text","operation":"collapse-spaces"}]'))
const aiHint = computed(() => t('支持模板变量，用户输入会作为消息内容发送给 AI。'))

const isPersisted = computed(() => workflows.value.some((item) => item.id === form.value.id))
const showGuide = computed(() => !isPersisted.value && !form.value.name.trim())
const selectedRun = computed(() => runs.value.find((item) => item.id === selectedRunId.value) || null)
const runNodeEntries = computed(() => {
  const run = selectedRun.value
  if (!run) return []
  const results = run.results && typeof run.results === 'object' ? run.results : {}
  const declared = Array.isArray(run.workflow?.nodes) ? run.workflow.nodes : []
  const ordered = declared.map((node) => node.id).filter((id) => results[id])
  const extra = Object.keys(results).filter((id) => !ordered.includes(id))
  return [...ordered, ...extra].map((id) => results[id])
})

function runStatusLabel(status) {
  return RUN_STATUS_KEYS[status] || status || '未知'
}

function runStatusClass(status) {
  if (status === 'success') return 'ok'
  if (status === 'error') return 'warn'
  if (status === 'running') return 'active'
  return 'muted'
}

function nodeStatusLabel(status) {
  return NODE_STATUS_KEYS[status] || status || '未知'
}

function nodeStatusClass(status) {
  if (status === 'success') return 'ok'
  if (status === 'error') return 'warn'
  if (status === 'running') return 'active'
  return 'muted'
}

function formatTime(timestamp) {
  if (!timestamp) return ''
  const date = new Date(timestamp)
  const pad = (value) => String(value).padStart(2, '0')
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function defaultConfigFor(type) {
  const base = createWorkflowNode(type, 0).config
  return JSON.parse(JSON.stringify(base))
}

function toFormNode(node) {
  const type = WORKFLOW_NODE_TYPES.includes(node?.type) ? node.type : 'ai'
  const defaults = defaultConfigFor(type)
  const config = { ...defaults, ...(node?.config && typeof node.config === 'object' ? node.config : {}) }
  const steps = Array.isArray(config.steps) ? config.steps : []
  const dependsOn = Array.isArray(node?.dependsOn) ? node.dependsOn : []
  return {
    id: node?.id || '',
    title: node?.title || '',
    type,
    dependsOnText: dependsOn.join(', '),
    retries: Number.isFinite(Number(node?.retries)) ? Number(node.retries) : 0,
    timeoutSec: Number.isFinite(Number(node?.timeoutSec)) ? Number(node.timeoutSec) : type === 'agent' ? 180 : 60,
    inputTemplate: node?.inputTemplate || '',
    whenNodeId: node?.when?.nodeId || '',
    whenEquals: typeof node?.when?.equals === 'string' ? node.when.equals : '',
    whenNotEquals: typeof node?.when?.notEquals === 'string' ? node.when.notEquals : '',
    recipeSource: config.recipeId ? 'saved' : 'inline',
    stepsText: steps.length ? JSON.stringify(steps, null, 2) : DEFAULT_RECIPE_STEPS,
    config
  }
}

function toForm(workflow) {
  const normalized = normalizeWorkflow(workflow)
  return {
    id: normalized.id,
    name: normalized.name,
    description: normalized.description,
    enabled: normalized.enabled,
    createdAt: normalized.createdAt,
    updatedAt: normalized.updatedAt,
    nodes: normalized.nodes.map(toFormNode)
  }
}

function createBlankForm() {
  return toForm(
    normalizeWorkflow({
      name: '',
      nodes: [createWorkflowNode('ai', 0)]
    })
  )
}

function resetForm() {
  form.value = createBlankForm()
  selectedRunId.value = selectedRunId.value || ''
}

function loadWorkflow(workflow) {
  form.value = toForm(workflow)
  runInput.value = ''
  runWorkspace.value = ''
}

function applyTemplate(template) {
  form.value = toForm(
    normalizeWorkflow({
      ...template.workflow,
      id: ''
    })
  )
  runInput.value = ''
  runWorkspace.value = ''
}

function openRecipes() {
  window.location.hash = '#/recipes'
}

function nextNodeId() {
  const used = new Set(form.value.nodes.map((node) => node.id))
  let index = form.value.nodes.length + 1
  while (used.has(`node-${index}`)) index += 1
  return `node-${index}`
}

function addNode() {
  if (form.value.nodes.length >= WORKFLOW_LIMITS.maxNodes) return
  const id = nextNodeId()
  form.value.nodes.push(
    toFormNode({
      ...createWorkflowNode('ai', 0),
      id,
      title: ''
    })
  )
}

function removeNode(index) {
  form.value.nodes.splice(index, 1)
}

function changeNodeType(node, value) {
  if (!WORKFLOW_NODE_TYPES.includes(value)) return
  node.type = value
  node.config = defaultConfigFor(value)
  node.stepsText = DEFAULT_RECIPE_STEPS
  node.recipeSource = 'inline'
  if (!node.timeoutSec || (value === 'agent' && node.timeoutSec === 60)) node.timeoutSec = value === 'agent' ? 180 : 60
}

function dependencyPlaceholder(node) {
  const ids = form.value.nodes.map((item) => item.id).filter((id) => id && id !== node.id)
  return ids.length ? ids.join(', ') : t('无其他节点')
}

function whenNodeOptions(node) {
  return [
    { value: '', label: t('不使用条件') },
    ...form.value.nodes
      .filter((item) => item !== node && item.id)
      .map((item) => ({ value: item.id, label: `${item.id} · ${item.title || item.type}` }))
  ]
}

function parseStepsText(text) {
  const raw = String(text || '').trim()
  if (!raw) return { ok: true, steps: [] }
  try {
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return { ok: false }
    return { ok: true, steps: parsed }
  } catch {
    return { ok: false }
  }
}

function buildWorkflowPayload() {
  const nodes = []
  for (const node of form.value.nodes) {
    const dependsOn = String(node.dependsOnText || '')
      .split(/[,，\n]+/)
      .map((item) => item.trim())
      .filter(Boolean)
    const when = node.whenNodeId
      ? {
          nodeId: node.whenNodeId,
          ...(node.whenEquals !== '' ? { equals: node.whenEquals } : {}),
          ...(node.whenNotEquals !== '' ? { notEquals: node.whenNotEquals } : {})
        }
      : null
    let config: any = {}
    if (node.type === 'recipe') {
      if (node.recipeSource === 'saved') {
        config = { recipeId: node.config.recipeId || '', steps: [] }
      } else {
        const parsed = parseStepsText(node.stepsText)
        if (!parsed.ok) {
          return {
            ok: false,
            error: t('节点 {p0} 的自定义步骤不是有效的 JSON 数组', { p0: node.id || node.title || '' })
          }
        }
        config = { recipeId: '', steps: parsed.steps }
      }
    } else if (node.type === 'ai') {
      config = { prompt: node.config.prompt || '' }
    } else if (node.type === 'http') {
      config = {
        method: node.config.method || 'GET',
        url: node.config.url || '',
        headersText: node.config.headersText || '',
        body: node.config.body || ''
      }
    } else if (node.type === 'agent') {
      config = {
        prompt: node.config.prompt || '',
        approvalPolicy: node.config.approvalPolicy || 'all',
        maxIterations: Number(node.config.maxIterations) || 6
      }
    } else if (node.type === 'condition') {
      config = { operator: node.config.operator || 'not-empty', value: node.config.value || '' }
    }
    nodes.push({
      id: String(node.id || '').trim(),
      title: String(node.title || '').trim(),
      type: node.type,
      dependsOn,
      retries: Number(node.retries) || 0,
      timeoutSec: Number(node.timeoutSec) || 60,
      inputTemplate: node.inputTemplate || '',
      when,
      config
    })
  }
  return {
    ok: true,
    workflow: {
      id: form.value.id,
      name: form.value.name,
      description: form.value.description,
      enabled: Boolean(form.value.enabled),
      nodes,
      createdAt: form.value.createdAt,
      updatedAt: form.value.updatedAt
    }
  }
}

async function loadState(preferredId = '') {
  loading.value = true
  errorText.value = ''
  const result = await workflowList()
  loading.value = false
  if (!result?.success) {
    errorText.value = result?.error || t('加载工作流失败')
    return
  }
  workflows.value = Array.isArray(result.workflows) ? result.workflows : []
  runs.value = Array.isArray(result.runs) ? result.runs : []
  if (preferredId) {
    const matched = workflows.value.find((item) => item.id === preferredId)
    if (matched) form.value = toForm(matched)
    selectedRunId.value = selectedRunId.value || runs.value[0]?.id || ''
  }
}

async function saveCurrent() {
  if (saving.value) return
  const built = buildWorkflowPayload()
  if (!built.ok) {
    showWarning(built.error)
    return
  }
  saving.value = true
  const result = await workflowSave(built.workflow)
  saving.value = false
  if (!result?.success) {
    showWarning(result?.error || t('保存工作流失败'))
    return
  }
  if (result.workflow) form.value = toForm(result.workflow)
  await loadState(result.workflow?.id || form.value.id)
  showSuccess(t('工作流已保存'))
}

async function confirmDelete() {
  deleteVisible.value = false
  const id = form.value.id
  const name = form.value.name
  if (!id) return
  const result = await workflowDelete(id)
  if (!result?.success) {
    showWarning(result?.error || t('删除工作流失败'))
    return
  }
  await loadState()
  resetForm()
  showSuccess(t('已删除工作流「{p0}」', { p0: name || id }))
}

function stopPolling() {
  if (pollTimer) {
    clearInterval(pollTimer)
    pollTimer = null
  }
}

async function pollRunning() {
  if (!form.value.id) return
  const result = await workflowRunList({ workflowId: form.value.id, limit: 5 })
  if (!result?.success) return
  const runningRun = (result.runs || []).find((item) => item.status === 'running')
  if (runningRun) activeRunId.value = runningRun.id
}

async function executeRun() {
  if (running.value || !isPersisted.value) return
  running.value = true
  activeRunId.value = ''
  errorText.value = ''
  stopPolling()
  pollTimer = setInterval(pollRunning, 700)
  try {
    const result = await workflowRun({
      id: form.value.id,
      input: runInput.value || '',
      workspace: runWorkspace.value.trim()
    })
    if (result?.run?.id) selectedRunId.value = result.run.id
    if (result?.success) {
      showSuccess(t('工作流运行成功'))
    } else if (result?.run?.status === 'cancelled') {
      showWarning(t('工作流运行已取消'))
    } else {
      showWarning(result?.error || t('工作流运行失败'))
    }
    await loadState()
    if (result?.run?.id) selectedRunId.value = result.run.id
  } finally {
    stopPolling()
    running.value = false
    activeRunId.value = ''
  }
}

async function cancelRun() {
  if (!activeRunId.value) return
  const result = await workflowRunCancel(activeRunId.value)
  if (!result?.success) showWarning(result?.error || t('取消运行失败'))
}

async function pickWorkspace() {
  const directory = await selectDirectory()
  if (directory) runWorkspace.value = directory
}

async function confirmClear() {
  clearVisible.value = false
  const result = await workflowRunClear({})
  if (!result?.success) {
    showWarning(result?.error || t('清空运行记录失败'))
    return
  }
  await loadState()
  selectedRunId.value = ''
  showSuccess(t('运行记录已清空'))
}

onMounted(async () => {
  await loadState()
  selectedRunId.value = runs.value[0]?.id || ''
})

onBeforeUnmount(() => {
  stopPolling()
})
</script>

<style scoped lang="scss" src="./styles/workflows.scss"></style>
