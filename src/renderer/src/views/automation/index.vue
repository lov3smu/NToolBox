<template>
  <PageLayout tool-path="/automation">
    <template #actions>
      <AppButton size="sm" :disabled="loading" @click="loadState">
        <AppIcon name="refresh" />
        {{ loading ? t('加载中...') : t('刷新') }}
      </AppButton>
      <AppButton variant="primary" size="sm" @click="resetForm">{{ t('新建规则') }}</AppButton>
    </template>

    <div class="page-body auto-page">
      <div v-if="errorText" class="auto-error">{{ errorText }}</div>
      <div class="auto-grid">
        <section class="panel auto-list-pane">
          <div class="panel-header">
            <span class="panel-title">{{ t('自动化规则') }}</span>
            <span class="panel-hint">{{ rules.length }}/{{ AUTOMATION_LIMITS.maxRules }}</span>
          </div>
          <div class="panel-body auto-list">
            <div v-if="!rules.length" class="auto-empty">
              {{ loading ? t('正在加载规则...') : t('暂无自动化规则，右侧可创建第一条规则') }}
            </div>
            <article v-for="rule in rules" :key="rule.id" class="auto-rule" :class="{ active: form.id === rule.id }">
              <div class="auto-rule-head">
                <span class="auto-rule-name" :title="rule.name">{{ rule.name }}</span>
                <span :class="['auto-chip', rule.enabled ? 'ok' : 'muted']">{{
                  rule.enabled ? t('已启用') : t('已停用')
                }}</span>
              </div>
              <div class="auto-rule-meta">
                {{ t(automationEventLabel(rule.event)) }} → {{ t(automationActionLabel(rule.action)) }}
              </div>
              <div class="auto-rule-meta">
                {{ t('冷却 {p0} 秒', { p0: rule.cooldownSec }) }}
                <template v-if="rule.lastTriggeredAt">
                  · {{ t('上次触发') }} {{ formatTime(rule.lastTriggeredAt) }}
                </template>
              </div>
              <div class="auto-rule-actions">
                <AppButton size="sm" @click="editRule(rule)">{{ t('编辑') }}</AppButton>
                <AppButton size="sm" @click="askDelete(rule)">{{ t('删除') }}</AppButton>
              </div>
            </article>
          </div>
        </section>

        <section class="panel auto-form-pane">
          <div class="panel-header">
            <span class="panel-title">{{ form.id ? t('编辑规则') : t('新建规则') }}</span>
            <span class="panel-hint">{{ form.id ? t('修改') : t('新') }}</span>
          </div>
          <div class="panel-body auto-form">
            <div v-if="showFormGuide" class="auto-guide">
              <div class="auto-guide-head">{{ t('三步创建第一条自动化') }}</div>
              <ol class="auto-guide-steps">
                <li>{{ t('选择触发事件与执行动作。') }}</li>
                <li>{{ t('按动作填写 Recipe、提示词或请求参数。') }}</li>
                <li>{{ t('保存后，事件发生时自动执行。') }}</li>
              </ol>
              <div class="auto-guide-presets">
                <span class="auto-guide-preset-label">{{ t('快速套用模板') }}</span>
                <AppButton size="sm" @click="applyPreset('clipboard-ai')">{{ t('剪贴板 AI 改写') }}</AppButton>
                <AppButton size="sm" @click="applyPreset('upload-recipe')">{{ t('上传后运行 Recipe') }}</AppButton>
              </div>
            </div>
            <div class="auto-grid-fields">
              <label class="auto-field">
                <span class="field-label">{{ t('规则名称') }}</span>
                <AppInput v-model="form.name" :placeholder="t('例如：图片上传后自动归档')" :maxlength="60" />
              </label>
              <label class="auto-field">
                <span class="field-label">{{ t('触发事件') }}</span>
                <AppSelect v-model="form.event" :options="eventOptions" />
              </label>
              <label class="auto-field">
                <span class="field-label">{{ t('执行动作') }}</span>
                <AppSelect v-model="form.action" :options="actionOptions" />
              </label>
              <label class="auto-field">
                <span class="field-label">{{ t('冷却间隔（秒）') }}</span>
                <AppInput v-model.number="form.cooldownSec" type="number" min="0" max="3600" />
              </label>
            </div>
            <div class="auto-hint">{{ t('同一规则在冷却时间内最多触发一次，0 表示不限制。') }}</div>

            <template v-if="form.action === 'recipe'">
              <label class="auto-field">
                <span class="field-label">{{ t('要运行的 Recipe') }}</span>
                <AppSelect v-model="form.config.recipeId" :options="recipeOptions" :placeholder="t('请选择 Recipe')" />
              </label>
              <div v-if="!recipeOptions.length" class="auto-hint is-warn">
                {{ t('暂无可用 Recipe，请先在链式 Recipe 页面创建。') }}
                <button type="button" class="auto-link" @click="openRecipes">{{ t('打开链式 Recipe') }}</button>
              </div>
              <div v-else class="auto-hint">{{ t('事件文本会作为输入传给 Recipe 的第一个步骤。') }}</div>
            </template>

            <template v-else-if="form.action === 'ai'">
              <label class="auto-field">
                <span class="field-label">{{ t('AI 提示词') }}</span>
                <AppTextarea
                  v-model="form.config.prompt"
                  class="auto-textarea"
                  :placeholder="t('例如：将剪贴板内容改写成一条发布文案')"
                  spellcheck="false"
                />
              </label>
              <div class="auto-hint">{{ t('事件文本会作为用户内容发送给 AI，事件不含文本时使用占位文本。') }}</div>
            </template>

            <template v-else-if="form.action === 'http'">
              <div class="auto-grid-fields">
                <label class="auto-field">
                  <span class="field-label">{{ t('请求方法') }}</span>
                  <AppSelect v-model="form.config.method" :options="methodOptions" />
                </label>
                <label class="auto-field">
                  <span class="field-label">{{ t('请求地址') }}</span>
                  <AppInput
                    v-model="form.config.url"
                    placeholder="https://api.example.com/hook/{{event}}"
                    spellcheck="false"
                  />
                </label>
              </div>
              <label class="auto-field">
                <span class="field-label">{{ t('请求头') }}</span>
                <AppTextarea
                  v-model="form.config.headers"
                  class="auto-textarea-sm"
                  :placeholder="t('请求头每行一条，格式为「名称: 值」')"
                  spellcheck="false"
                />
              </label>
              <label class="auto-field">
                <span class="field-label">{{ t('请求体') }}</span>
                <AppTextarea
                  v-model="form.config.body"
                  class="auto-textarea-sm"
                  :placeholder="t('GET 与 HEAD 请求不包含请求体')"
                  spellcheck="false"
                />
              </label>
              <div class="auto-hint">{{ templateHint }}</div>
            </template>

            <div class="auto-toggle">
              <AppSwitch v-model="form.enabled" />
              {{ t('启用规则（关闭后不会响应事件）') }}
            </div>

            <div class="auto-form-actions">
              <AppButton @click="resetForm">{{ t('清空表单') }}</AppButton>
              <AppButton variant="primary" :disabled="saving" @click="saveRule">
                {{ saving ? t('保存中...') : form.id ? t('保存修改') : t('保存规则') }}
              </AppButton>
            </div>
          </div>
        </section>
      </div>

      <section class="panel auto-runs-panel">
        <div class="panel-header">
          <span class="panel-title">{{ t('最近执行') }}</span>
          <span class="panel-hint">{{ t('保留最近 {p0} 条记录', { p0: AUTOMATION_LIMITS.runRetention }) }}</span>
          <AppButton size="sm" :disabled="!runs.length" @click="clearVisible = true">{{ t('清空记录') }}</AppButton>
        </div>
        <div class="panel-body auto-runs">
          <div v-if="!runs.length" class="auto-empty">
            {{ t('暂无执行记录，触发剪贴板、上传或查询事件后会自动执行') }}
          </div>
          <div
            v-for="run in runs"
            :key="run.id"
            class="auto-run"
            :class="{ 'is-highlighted': route.query.run === run.id }"
          >
            <span :class="['auto-chip', runStatusClass(run.status)]">{{ t(runStatusLabel(run.status)) }}</span>
            <span class="auto-run-name">{{ run.ruleName || run.ruleId }}</span>
            <span class="auto-run-meta">
              {{ t(automationEventLabel(run.event)) }} → {{ t(automationActionLabel(run.action)) }}
            </span>
            <span class="auto-run-meta">{{ formatTime(run.createdAt) }}</span>
            <span v-if="run.durationMs" class="auto-run-meta">{{ run.durationMs }} ms</span>
            <span v-if="run.error" class="auto-run-result is-error" :title="run.error">{{ run.error }}</span>
            <span v-else-if="run.result" class="auto-run-result" :title="run.result">{{ run.result }}</span>
          </div>
        </div>
      </section>
    </div>

    <MessageDialog
      :visible="deleteVisible"
      type="confirm"
      :title="t('删除规则')"
      :message="t('将删除自动化规则「{p0}」，此操作无法撤销。', { p0: pendingRule?.name || '' })"
      @confirm="confirmDelete"
      @cancel="deleteVisible = false"
      @close="deleteVisible = false"
    />

    <MessageDialog
      :visible="clearVisible"
      type="confirm"
      :title="t('清空执行记录')"
      :message="t('将删除所有已完成的执行记录，此操作无法撤销。')"
      @confirm="confirmClear"
      @cancel="clearVisible = false"
      @close="clearVisible = false"
    />
  </PageLayout>
</template>

<script setup lang="ts">
defineOptions({ name: 'Automation' })
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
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
import { automationClearRuns, automationDeleteRule, automationList, automationSaveRule } from '@/ipc'
import { HTTP_METHODS } from '@shared/httpClient'
import {
  AUTOMATION_ACTION_TYPES,
  AUTOMATION_EVENT_TYPES,
  AUTOMATION_LIMITS,
  automationActionLabel,
  automationEventLabel
} from '@shared/automation'
import { normalizeRecipes } from '@shared/recipes'

const { config } = useConfig()
const { showSuccess, showWarning } = useToast()
const route = useRoute()

const rules = ref([])
const runs = ref([])
const loading = ref(false)
const saving = ref(false)
const errorText = ref('')
const deleteVisible = ref(false)
const clearVisible = ref(false)
const pendingRule = ref(null)
const form = ref(blankForm())

const eventOptions = AUTOMATION_EVENT_TYPES.map((item) => ({ value: item.value, label: t(item.label) }))
const actionOptions = AUTOMATION_ACTION_TYPES.map((item) => ({ value: item.value, label: t(item.label) }))
const methodOptions = HTTP_METHODS.map((method) => ({ value: method, label: method }))

const recipeOptions = computed(() =>
  normalizeRecipes(config.value?.recipes).map((recipe) => ({
    value: recipe.id,
    label: recipe.name || recipe.id,
    description: t('{p0} 个步骤', { p0: recipe.steps.length })
  }))
)

const templateHint = computed(() =>
  t('地址、请求头与请求体支持 {{text}}（事件文本）与 {{event}}（事件类型）占位符，发送前替换。')
)

const showFormGuide = computed(() => !form.value.id && !form.value.name.trim())

function applyPreset(id) {
  const base = blankForm()
  if (id === 'clipboard-ai') {
    form.value = {
      ...base,
      name: t('剪贴板 AI 改写'),
      event: 'clipboard.changed',
      action: 'ai',
      cooldownSec: 30,
      config: {
        ...base.config,
        prompt: t('将剪贴板内容改写成一条简洁的发布文案。')
      }
    }
    return
  }
  form.value = {
    ...base,
    name: t('上传完成后运行 Recipe'),
    event: 'upload.done',
    action: 'recipe',
    cooldownSec: 0,
    config: {
      ...base.config,
      recipeId: recipeOptions.value[0]?.value || ''
    }
  }
}

const RUN_STATUS_LABELS = {
  pending: '排队中',
  running: '执行中',
  success: '成功',
  error: '失败'
}

function runStatusLabel(status) {
  return RUN_STATUS_LABELS[status] || status
}

function runStatusClass(status) {
  if (status === 'success') return 'ok'
  if (status === 'error') return 'warn'
  return 'muted'
}

function blankForm() {
  return {
    id: '',
    name: '',
    event: 'clipboard.changed',
    action: 'recipe',
    cooldownSec: 60,
    enabled: true,
    config: {
      recipeId: '',
      prompt: '',
      method: 'POST',
      url: '',
      headers: 'Content-Type: application/json',
      body: '{"event":"{{event}}","text":"{{text}}"}'
    }
  }
}

function fillForm(rule) {
  const base = blankForm()
  form.value = {
    ...base,
    ...rule,
    config: { ...base.config, ...(rule.config || {}) }
  }
}

function resetForm() {
  form.value = blankForm()
}

function editRule(rule) {
  fillForm(rule)
}

function openRecipes() {
  window.location.hash = '#/recipes'
}

async function loadState() {
  loading.value = true
  errorText.value = ''
  const result = await automationList()
  loading.value = false
  if (!result?.success) {
    errorText.value = result?.error || t('加载自动化规则失败')
    return
  }
  rules.value = Array.isArray(result.rules) ? result.rules : []
  runs.value = Array.isArray(result.runs) ? result.runs : []
}

onMounted(async () => {
  await loadState()
})
async function saveRule() {
  if (saving.value) return
  saving.value = true
  const result = await automationSaveRule({ ...form.value, config: { ...form.value.config } })
  saving.value = false
  if (!result?.success) {
    showWarning(result?.error || t('保存自动化规则失败'))
    return
  }
  rules.value = Array.isArray(result.rules) ? result.rules : []
  if (result.rule) fillForm(result.rule)
  showSuccess(t('自动化规则已保存'))
}

function askDelete(rule) {
  pendingRule.value = rule
  deleteVisible.value = true
}

async function confirmDelete() {
  deleteVisible.value = false
  const rule = pendingRule.value
  pendingRule.value = null
  if (!rule) return
  const result = await automationDeleteRule(rule.id)
  if (!result?.success) {
    showWarning(result?.error || t('删除自动化规则失败'))
    return
  }
  rules.value = Array.isArray(result.rules) ? result.rules : []
  if (form.value.id === rule.id) resetForm()
  showSuccess(t('已删除自动化规则「{p0}」', { p0: rule.name }))
}

async function confirmClear() {
  clearVisible.value = false
  const result = await automationClearRuns()
  if (!result?.success) {
    showWarning(result?.error || t('清空执行记录失败'))
    return
  }
  runs.value = Array.isArray(result.runs) ? result.runs : []
  showSuccess(t('执行记录已清空'))
}

function formatTime(timestamp) {
  if (!timestamp) return ''
  const date = new Date(timestamp)
  const pad = (value) => String(value).padStart(2, '0')
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}
</script>

<style scoped lang="scss">
.auto-page {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.auto-error {
  padding: 8px 10px;
  border: 1px solid rgba(var(--error-rgb), 0.25);
  border-radius: var(--radius-sm);
  background: rgba(var(--error-rgb), 0.08);
  color: var(--error-color);
  font-size: var(--font-size-dense);
}

.auto-grid {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(300px, 380px) minmax(0, 1fr);
  gap: 12px;
  align-items: stretch;
}

.auto-grid > .panel {
  margin-top: 0;
}

.auto-list-pane,
.auto-form-pane {
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.auto-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.auto-empty {
  padding: 24px 12px;
  color: var(--text-tertiary);
  font-size: var(--font-size-dense);
  text-align: center;
}

.auto-rule {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 12px;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  background: var(--surface);
}

.auto-rule.active {
  border-color: var(--accent-color);
  background: var(--surface-hover);
}

.auto-rule-head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.auto-rule-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  color: var(--text-primary);
  font-size: var(--font-size-dense);
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.auto-rule-meta {
  color: var(--text-secondary);
  font-size: var(--font-size-xs);
  line-height: 1.5;
  word-break: break-word;
}

.auto-rule-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 2px;
}

.auto-chip {
  padding: 1px 7px;
  border-radius: var(--radius-pill);
  font-size: var(--font-size-xs);
  white-space: nowrap;
}

.auto-chip.ok {
  border: 1px solid rgba(var(--success-rgb), 0.35);
  background: rgba(var(--success-rgb), 0.12);
  color: var(--success-dark);
}

.auto-chip.warn {
  border: 1px solid rgba(var(--warning-rgb), 0.4);
  background: rgba(var(--warning-rgb), 0.12);
  color: var(--warning-dark);
}

.auto-chip.muted {
  border: 1px solid var(--border-color);
  background: var(--surface-muted);
  color: var(--text-tertiary);
}

.auto-form {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.auto-guide {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 12px;
  border: 1px dashed rgba(var(--accent-rgb), 0.45);
  border-radius: var(--radius-md);
  background: rgba(var(--accent-rgb), 0.05);
}

.auto-guide-head {
  font-size: var(--font-size-dense);
  font-weight: 600;
  color: var(--text-primary);
}

.auto-guide-steps {
  margin: 0;
  padding-left: 18px;
  color: var(--text-secondary);
  font-size: var(--font-size-xs);
  line-height: 1.7;
}

.auto-guide-presets {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.auto-guide-preset-label {
  font-size: var(--font-size-xs);
  color: var(--text-tertiary);
}

.auto-grid-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.auto-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.auto-hint {
  padding: 6px 10px;
  border-radius: var(--radius-sm);
  background: var(--surface-muted);
  color: var(--text-tertiary);
  font-size: var(--font-size-xs);
  line-height: 1.5;
}

.auto-hint.is-warn {
  color: var(--warning-dark);
}

.auto-link {
  padding: 0;
  border: none;
  background: none;
  color: var(--accent-color);
  font-size: inherit;
  cursor: pointer;
}

.auto-link:hover {
  text-decoration: underline;
}

.auto-textarea {
  min-height: 110px;
  font-family: var(--font-mono);
}

.auto-textarea-sm {
  min-height: 72px;
  font-family: var(--font-mono);
}

.auto-toggle {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--text-secondary);
  font-size: var(--font-size-dense);
}

.auto-form-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  margin-top: auto;
}

.auto-runs-panel {
  flex: 0 0 auto;
  max-height: 240px;
  display: flex;
  flex-direction: column;
}

.auto-runs {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.auto-run {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 26px;
  font-size: var(--font-size-xs);
}

.auto-run.is-highlighted {
  margin-left: -4px;
  padding-left: 4px;
  border-left: 2px solid var(--accent-color);
}

.auto-run-name {
  max-width: 200px;
  overflow: hidden;
  color: var(--text-primary);
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.auto-run-meta {
  color: var(--text-tertiary);
  white-space: nowrap;
}

.auto-run-result {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  color: var(--text-secondary);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.auto-run-result.is-error {
  color: var(--error-dark);
}

@media (max-width: 1000px) {
  .auto-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .auto-list {
    max-height: 280px;
  }

  .auto-runs-panel {
    max-height: 220px;
  }
}

@media (max-width: 720px) {
  .auto-grid-fields {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
