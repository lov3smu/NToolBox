<template>
  <template v-for="(node, index) in nodes" :key="`${node.type}-${node.id || index}`">
    <component
      :is="node.level === 1 ? 'h1' : node.level === 3 ? 'h3' : 'h2'"
      v-if="node.type === 'heading'"
      class="plugin-ui-heading"
    >
      {{ node.text }}
    </component>
    <p v-else-if="node.type === 'text'" class="plugin-ui-text">{{ node.text }}</p>
    <div v-else-if="node.type === 'alert'" class="plugin-ui-alert" :class="`is-${node.tone}`">
      {{ node.text }}
    </div>
    <hr v-else-if="node.type === 'divider'" class="plugin-ui-divider" />
    <section v-else-if="node.type === 'section'" class="plugin-ui-section">
      <div v-if="node.title || node.description" class="plugin-ui-section-head">
        <h3 v-if="node.title" class="plugin-ui-section-title">{{ node.title }}</h3>
        <p v-if="node.description" class="plugin-ui-section-desc">{{ node.description }}</p>
      </div>
      <div class="plugin-ui-section-body">
        <PluginUiNode
          :nodes="node.nodes"
          :values="values"
          :field-errors="fieldErrors"
          :running="running"
          @action="$emit('action', $event)"
          @update-value="(id, value) => emit('update-value', id, value)"
        />
      </div>
    </section>
    <div v-else-if="node.type === 'columns'" class="plugin-ui-columns" :class="`is-${node.columns.length}`">
      <div v-for="(column, columnIndex) in node.columns" :key="columnIndex" class="plugin-ui-column">
        <PluginUiNode
          :nodes="column"
          :values="values"
          :field-errors="fieldErrors"
          :running="running"
          @action="$emit('action', $event)"
          @update-value="(id, value) => emit('update-value', id, value)"
        />
      </div>
    </div>
    <div v-else-if="node.type === 'steps'" class="plugin-ui-steps">
      <div v-if="node.title || node.description" class="plugin-ui-steps-head">
        <h3 v-if="node.title" class="plugin-ui-steps-title">{{ node.title }}</h3>
        <p v-if="node.description" class="plugin-ui-steps-desc">{{ node.description }}</p>
      </div>
      <div class="plugin-ui-step-head">
        <span class="plugin-ui-step-count">
          {{ t('步骤 {current} / {total}', { current: stepIndex(node, index) + 1, total: node.steps.length }) }}
        </span>
        <h4 v-if="currentStep(node, index).title" class="plugin-ui-step-title">
          {{ currentStep(node, index).title }}
        </h4>
        <p v-if="currentStep(node, index).description" class="plugin-ui-step-desc">
          {{ currentStep(node, index).description }}
        </p>
      </div>
      <div class="plugin-ui-step-body">
        <PluginUiNode
          :nodes="currentStep(node, index).nodes"
          :values="values"
          :field-errors="fieldErrors"
          :running="running"
          @action="$emit('action', $event)"
          @update-value="(id, value) => emit('update-value', id, value)"
        />
      </div>
      <div class="plugin-ui-step-actions">
        <AppButton
          variant="ghost"
          size="sm"
          :disabled="running || stepIndex(node, index) === 0"
          @click="goToStep(node, index, -1)"
        >
          {{ t('上一步') }}
        </AppButton>
        <AppButton
          v-if="stepIndex(node, index) < node.steps.length - 1"
          variant="primary"
          size="sm"
          :disabled="running"
          @click="nextStep(node, index)"
        >
          {{ t('下一步') }}
        </AppButton>
        <span v-if="stepError(node, index)" class="plugin-ui-error">{{ stepError(node, index) }}</span>
      </div>
    </div>
    <iframe
      v-else-if="node.type === 'html'"
      class="plugin-ui-html"
      :srcdoc="sandboxedHtml(node)"
      sandbox=""
      :style="{ height: `${node.height}px` }"
      :title="node.title || t('插件 HTML 组件')"
      tabindex="-1"
      inert
      referrerpolicy="no-referrer"
    />
    <label v-else-if="node.type === 'input'" class="plugin-ui-field" :for="`plugin-field-${node.id}`">
      <span class="plugin-ui-label">{{ node.label }}</span>
      <AppTextarea
        v-if="node.inputType === 'textarea'"
        :id="`plugin-field-${node.id}`"
        :model-value="values[node.id]"
        :placeholder="node.placeholder"
        :aria-label="node.label"
        :required="node.required"
        :minlength="node.minLength"
        :maxlength="node.maxLength"
        :invalid="Boolean(fieldErrors[node.id])"
        auto-grow
        @update:model-value="(value) => emit('update-value', node.id, value)"
      />
      <AppInput
        v-else
        :id="`plugin-field-${node.id}`"
        :model-value="values[node.id]"
        :type="node.inputType || 'text'"
        :placeholder="node.placeholder"
        :aria-label="node.label"
        :required="node.required"
        :min="node.min"
        :max="node.max"
        :minlength="node.minLength"
        :maxlength="node.maxLength"
        :invalid="Boolean(fieldErrors[node.id])"
        @update:model-value="(value) => emit('update-value', node.id, value)"
      />
      <span v-if="node.help" class="plugin-ui-help">{{ node.help }}</span>
      <span v-if="fieldErrors[node.id]" class="plugin-ui-error">{{ fieldErrors[node.id] }}</span>
    </label>
    <label v-else-if="node.type === 'select'" class="plugin-ui-field" :for="`plugin-field-${node.id}`">
      <span class="plugin-ui-label">{{ node.label }}</span>
      <AppSelect
        :model-value="values[node.id]"
        :options="node.options"
        :aria-label="node.label"
        :placeholder="node.label"
        :invalid="Boolean(fieldErrors[node.id])"
        @update:model-value="(value) => emit('update-value', node.id, value)"
      />
      <span v-if="node.help" class="plugin-ui-help">{{ node.help }}</span>
      <span v-if="fieldErrors[node.id]" class="plugin-ui-error">{{ fieldErrors[node.id] }}</span>
    </label>
    <label v-else-if="node.type === 'switch'" class="plugin-ui-switch">
      <AppSwitch
        :model-value="values[node.id]"
        :aria-label="node.label"
        @update:model-value="(value) => emit('update-value', node.id, value)"
      />
      <span class="plugin-ui-switch-label">{{ node.label }}</span>
      <span v-if="node.help" class="plugin-ui-help">{{ node.help }}</span>
    </label>
    <div v-else-if="node.type === 'button'" class="plugin-ui-button-row">
      <AppButton
        :variant="node.variant === 'ghost' ? 'ghost' : 'primary'"
        size="sm"
        :disabled="running || node.disabled"
        @click="$emit('action', node)"
      >
        {{ node.label }}
      </AppButton>
    </div>
  </template>
</template>

<script setup lang="ts">
defineOptions({ name: 'PluginUiNode' })

import { inject, reactive, watch } from 'vue'
import { AppButton, AppInput, AppSelect, AppSwitch, AppTextarea } from '@/components'
import { t } from '@/i18n'

const props = defineProps<{
  nodes: any[]
  values: Record<string, any>
  fieldErrors: Record<string, string>
  running: boolean
}>()

const emit = defineEmits<{
  action: [node: any]
  'update-value': [id: string, value: any]
}>()

const validateNodes = inject<((_nodes: any[]) => string[]) | null>('pluginUiValidate', null)
const stepIndexes = reactive<Record<string, number>>({})
const stepErrors = reactive<Record<string, string>>({})

function stepKey(node, index: number) {
  return `${node.type}-${node.id || index}`
}

function stepIndex(node, index: number) {
  const key = stepKey(node, index)
  const length = Array.isArray(node.steps) ? node.steps.length : 1
  return Math.min(Math.max(stepIndexes[key] ?? 0, 0), Math.max(length - 1, 0))
}

function currentStep(node, index: number) {
  return node.steps[stepIndex(node, index)]
}

function stepError(node, index: number) {
  return stepErrors[stepKey(node, index)] || ''
}

function goToStep(node, index: number, delta: number) {
  const key = stepKey(node, index)
  const next = Math.min(Math.max(stepIndex(node, index) + delta, 0), node.steps.length - 1)
  stepIndexes[key] = next
  stepErrors[key] = ''
}

function nextStep(node, index: number) {
  const key = stepKey(node, index)
  const step = currentStep(node, index)
  const errors = validateNodes ? validateNodes(step.nodes) : []
  if (errors.length) {
    stepErrors[key] = errors.join('；')
    return
  }
  stepErrors[key] = ''
  goToStep(node, index, 1)
}

watch(
  () => props.values,
  () => {
    for (const key of Object.keys(stepErrors)) delete stepErrors[key]
  },
  { deep: true }
)

const SANDBOX_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'; frame-src 'none'; object-src 'none'"

function escapeHtmlFallback(value: string) {
  return value.replace(/[&<>"']/g, (char) => {
    if (char === '&') return '&amp;'
    if (char === '<') return '&lt;'
    if (char === '>') return '&gt;'
    if (char === '"') return '&quot;'
    return '&#39;'
  })
}

function sandboxedHtml(node) {
  let content: string
  try {
    const doc = new DOMParser().parseFromString(`<body>${node.html || ''}</body>`, 'text/html')
    for (const element of Array.from(doc.querySelectorAll('script,meta,base,link,iframe,frame,object,embed,form'))) {
      element.remove()
    }
    for (const element of Array.from(doc.querySelectorAll('*'))) {
      for (const attr of Array.from(element.attributes)) {
        const name = attr.name.toLowerCase()
        if (name.startsWith('on') || ['href', 'xlink:href', 'srcset', 'action', 'formaction'].includes(name)) {
          element.removeAttribute(attr.name)
        }
      }
    }
    content = doc.body.innerHTML
  } catch {
    content = escapeHtmlFallback(String(node.html || ''))
  }
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${SANDBOX_CSP}"><style>html,body{margin:0;padding:0;overflow:hidden}body{font-family:system-ui,-apple-system,sans-serif;font-size:13px;line-height:1.5}*{box-sizing:border-box}</style></head><body>${content}</body></html>`
}
</script>

<style scoped lang="scss">
.plugin-ui-heading {
  margin: 4px 0 0;
  font-size: var(--font-size-md);
}

.plugin-ui-text {
  margin: 0;
  color: var(--text-secondary);
  font-size: var(--font-size-base, 14px);
  line-height: 1.6;
  white-space: pre-wrap;
}

.plugin-ui-alert {
  padding: 10px 12px;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
  background: var(--surface-muted);
  color: var(--text-secondary);
  font-size: var(--font-size-dense);
  line-height: 1.5;
}

.plugin-ui-alert.is-success {
  border-color: var(--success-color);
}

.plugin-ui-alert.is-warning {
  border-color: var(--warning-color);
}

.plugin-ui-alert.is-danger {
  border-color: var(--danger-color);
}

.plugin-ui-divider {
  width: 100%;
  margin: 4px 0;
  border: 0;
  border-top: 1px solid var(--border-color);
}

.plugin-ui-section {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  background: var(--surface-muted);
}

.plugin-ui-section-head {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.plugin-ui-section-title {
  margin: 0;
  font-size: var(--font-size-base, 14px);
}

.plugin-ui-section-desc {
  margin: 0;
  color: var(--text-tertiary);
  font-size: var(--font-size-dense);
  line-height: 1.5;
}

.plugin-ui-section-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.plugin-ui-columns {
  display: grid;
  gap: 12px;
  align-items: start;
}

.plugin-ui-columns.is-2 {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.plugin-ui-columns.is-3 {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

.plugin-ui-column {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}

@media (max-width: 720px) {
  .plugin-ui-columns.is-2,
  .plugin-ui-columns.is-3 {
    grid-template-columns: 1fr;
  }
}

.plugin-ui-steps {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  background: var(--surface-muted);
}

.plugin-ui-steps-head,
.plugin-ui-step-head {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.plugin-ui-steps-title,
.plugin-ui-step-title {
  margin: 0;
  font-size: var(--font-size-base, 14px);
}

.plugin-ui-steps-desc,
.plugin-ui-step-desc {
  margin: 0;
  color: var(--text-tertiary);
  font-size: var(--font-size-dense);
  line-height: 1.5;
}

.plugin-ui-step-count {
  color: var(--text-tertiary);
  font-size: var(--font-size-dense);
}

.plugin-ui-step-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.plugin-ui-step-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.plugin-ui-html {
  display: block;
  width: 100%;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
  background: var(--surface-muted);
  pointer-events: none;
}

.plugin-ui-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.plugin-ui-label {
  color: var(--text-primary);
  font-size: var(--font-size-dense);
  font-weight: 500;
}

.plugin-ui-help {
  color: var(--text-tertiary);
  font-size: var(--font-size-dense);
}

.plugin-ui-error {
  color: var(--danger-color);
  font-size: var(--font-size-dense);
}

.plugin-ui-switch {
  display: flex;
  align-items: center;
  gap: 10px;
  color: var(--text-primary);
  font-size: var(--font-size-dense);
}

.plugin-ui-switch-label {
  min-width: 0;
}

.plugin-ui-button-row {
  display: flex;
  gap: 8px;
}
</style>
