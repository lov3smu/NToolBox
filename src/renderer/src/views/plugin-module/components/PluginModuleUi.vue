<template>
  <div class="plugin-ui">
    <PluginUiNode
      :nodes="visibleNodes"
      :values="values"
      :field-errors="fieldErrors"
      :running="running"
      @action="runAction"
      @update-value="updateValue"
    />

    <div v-if="result.visible" class="plugin-ui-result" :class="`is-${result.tone}`" role="status">
      <div v-if="result.format === 'markdown'" class="plugin-ui-result-markdown" v-html="renderedResult" />
      <pre v-else>{{ result.text }}</pre>
    </div>
  </div>
</template>

<script setup lang="ts">
defineOptions({ name: 'PluginModuleUi' })

import { computed, provide, reactive, ref, watch } from 'vue'
import { pluginsRunAction, skillsExecute } from '@/ipc'
import { t } from '@/i18n'
import { useToast } from '@/composables'
import { copyToClipboard } from '@/utils/clipboard'
import { renderMarkdown } from '@/utils/markdown'
import PluginUiNode from './PluginUiNode.vue'

const props = defineProps<{
  nodes: any[]
  pluginName?: string
  allowedSkills?: string[]
  allowedSandboxActions?: string[]
}>()

const { showSuccess, showError } = useToast()
const values = reactive<Record<string, any>>({})
const fieldErrors = reactive<Record<string, string>>({})
const running = ref(false)
const result = reactive({ visible: false, tone: 'success', text: '', format: 'text' })

const PLACEHOLDER_RE = /\{\{\s*([a-zA-Z0-9_-]+)\s*\}\}/g
const EXACT_PLACEHOLDER_RE = /^\{\{\s*([a-zA-Z0-9_-]+)\s*\}\}$/
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function flattenNodes(nodes: any[]): any[] {
  const result: any[] = []
  for (const node of Array.isArray(nodes) ? nodes : []) {
    if (node?.type === 'section') result.push(...flattenNodes(node.nodes))
    else if (node?.type === 'columns') {
      for (const column of node.columns || []) result.push(...flattenNodes(column))
    } else if (node?.type === 'steps') {
      for (const step of node.steps || []) result.push(...flattenNodes(step.nodes))
    } else if (node?.id) result.push(node)
  }
  return result
}

const inputNodes = computed(() => new Map(flattenNodes(props.nodes).map((node) => [node.id, node])))
const renderedResult = computed(() => renderMarkdown(result.text))

function matchesCondition(condition) {
  if (!condition) return true
  if (Array.isArray(condition.all)) return condition.all.every((item) => matchesCondition(item))
  if (Array.isArray(condition.any)) return condition.any.some((item) => matchesCondition(item))
  const actual = values[condition.input]
  if (condition.op === 'isEmpty') return String(actual ?? '').trim() === ''
  if (condition.op === 'notEmpty') return String(actual ?? '').trim() !== ''
  if (condition.op === 'equals') return String(actual ?? '') === String(condition.value ?? '')
  if (condition.op === 'notEquals') return String(actual ?? '') !== String(condition.value ?? '')
  if (condition.op === 'contains') return String(actual ?? '').includes(String(condition.value ?? ''))
  if (condition.op === 'greaterThan' || condition.op === 'lessThan') {
    const left = Number(actual)
    const right = Number(condition.value)
    if (!Number.isFinite(left) || !Number.isFinite(right)) return false
    return condition.op === 'greaterThan' ? left > right : left < right
  }
  return false
}

function filterVisibleNodes(nodes: any[]): any[] {
  const result: any[] = []
  for (const node of Array.isArray(nodes) ? nodes : []) {
    if (!matchesCondition(node.when)) continue
    if (node.type === 'section') {
      const childNodes = filterVisibleNodes(node.nodes)
      if (!childNodes.length) continue
      result.push({ ...node, nodes: childNodes })
    } else if (node.type === 'columns') {
      const columns = (node.columns || []).map((column) => filterVisibleNodes(column)).filter((column) => column.length)
      if (!columns.length) continue
      result.push({ ...node, columns })
    } else if (node.type === 'steps') {
      const steps = (node.steps || []).map((step) => ({ ...step, nodes: filterVisibleNodes(step.nodes) }))
      result.push({ ...node, steps })
    } else if (node.type === 'button') {
      result.push({ ...node, disabled: Boolean(node.disabledWhen && matchesCondition(node.disabledWhen)) })
    } else {
      result.push(node)
    }
  }
  return result
}

const visibleNodes = computed(() => filterVisibleNodes(props.nodes))

function resetState() {
  for (const key of Object.keys(values)) delete values[key]
  for (const node of flattenNodes(props.nodes)) {
    if (node.type === 'input') values[node.id] = node.defaultValue ?? ''
    else if (node.type === 'select') values[node.id] = node.defaultValue ?? node.options?.[0]?.value ?? ''
    else if (node.type === 'switch') values[node.id] = node.defaultValue === true
  }
  running.value = false
  result.visible = false
  result.text = ''
  result.format = 'text'
  for (const key of Object.keys(fieldErrors)) delete fieldErrors[key]
}

function updateValue(id: string, value: any) {
  values[id] = value
}

watch(() => props.nodes, resetState, { immediate: true, deep: true })
watch(
  values,
  () => {
    for (const key of Object.keys(fieldErrors)) delete fieldErrors[key]
  },
  { deep: true }
)

function showResult(tone: 'success' | 'error', text: string, format = 'text') {
  result.tone = tone
  result.text = text
  result.format = format
  result.visible = true
}

function valueForInput(id: string) {
  const node = inputNodes.value.get(id)
  const value = values[id]
  if (!node) return value ?? ''
  if (node.type === 'switch') return value === true
  if (node.type === 'input' && node.inputType === 'number') {
    const numeric = Number(value)
    return Number.isFinite(numeric) && String(value).trim() !== '' ? numeric : value
  }
  return value ?? ''
}

function resolveValue(raw: any, exact = false) {
  if (typeof raw !== 'string') return raw
  if (exact) {
    const match = raw.match(EXACT_PLACEHOLDER_RE)
    if (match) return valueForInput(match[1])
  }
  return raw.replace(PLACEHOLDER_RE, (_match, id) => String(valueForInput(id) ?? ''))
}

function isValidHttpUrl(value: string) {
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

function validateNodeList(fieldNodes: any[]): string[] {
  for (const key of Object.keys(fieldErrors)) delete fieldErrors[key]
  const messages: string[] = []
  for (const node of fieldNodes) {
    if (node.type !== 'input' && node.type !== 'select') continue
    const text = String(values[node.id] ?? '')
    let error = ''
    if (node.required === true && !text.trim()) {
      error = t('{field}为必填项', { field: node.label })
    } else if (node.type === 'input') {
      if (node.minLength !== undefined && text.length < node.minLength) {
        error = t('{field}至少需要 {min} 个字符', { field: node.label, min: node.minLength })
      } else if (node.maxLength !== undefined && text.length > node.maxLength) {
        error = t('{field}最多允许 {max} 个字符', { field: node.label, max: node.maxLength })
      } else if (node.inputType === 'number' && text.trim() !== '') {
        const numeric = Number(text)
        if (!Number.isFinite(numeric)) {
          error = t('{field}必须是数字', { field: node.label })
        } else if (node.min !== undefined && numeric < node.min) {
          error = t('{field}不能小于 {min}', { field: node.label, min: node.min })
        } else if (node.max !== undefined && numeric > node.max) {
          error = t('{field}不能大于 {max}', { field: node.label, max: node.max })
        }
      }
    }
    if (!error && node.type === 'input' && node.format && text.trim() !== '') {
      if (node.format === 'email' && !EMAIL_RE.test(text.trim())) {
        error = t('{field}不是有效的邮箱地址', { field: node.label })
      } else if (node.format === 'url' && !isValidHttpUrl(text.trim())) {
        error = t('{field}不是有效的 URL', { field: node.label })
      } else if (node.format === 'integer' && !/^-?\d+$/.test(text.trim())) {
        error = t('{field}必须是整数', { field: node.label })
      }
    }
    if (error) {
      fieldErrors[node.id] = error
      messages.push(error)
    }
  }
  return messages
}

function validateFields(): string[] {
  return validateNodeList(flattenNodes(visibleNodes.value))
}

function validateNodes(nodes: any[]): string[] {
  return validateNodeList(flattenNodes(filterVisibleNodes(nodes)))
}

provide('pluginUiValidate', validateNodes)

function resolveSkillParams(action) {
  const params: Record<string, any> = {}
  for (const [key, raw] of Object.entries(action.params || {})) {
    params[key] = resolveValue(raw, true)
  }
  if (action.action) params.action = action.action
  return params
}

function resultFormat(node) {
  return node?.resultFormat === 'markdown' ? 'markdown' : 'text'
}

async function runAction(node) {
  if (running.value || !node?.action || node.disabled) return
  const action = node.action
  if (action.type === 'reset') {
    resetState()
    showResult('success', t('表单已重置'))
    return
  }
  const errors = validateFields()
  if (errors.length) {
    showResult('error', errors.join('；'))
    return
  }
  if (action.type === 'copy') {
    const text = resolveValue(action.text || '', false)
    if (!String(text).trim()) {
      showResult('error', t('没有可复制的内容'))
      return
    }
    const ok = await copyToClipboard(String(text))
    if (ok) {
      showSuccess(t('已复制到剪贴板'))
      showResult('success', t('已复制到剪贴板'))
    } else {
      showError(t('复制失败'))
      showResult('error', t('复制失败'))
    }
    return
  }
  if (action.type === 'skill') {
    if (!Array.isArray(props.allowedSkills) || !props.allowedSkills.includes(action.skill)) {
      showResult('error', t('该动作引用的技能不属于当前插件'))
      return
    }
    running.value = true
    result.visible = false
    try {
      const response: any = await skillsExecute(action.skill, resolveSkillParams(action))
      if (response?.success) {
        const content = typeof response.content === 'string' ? response.content : ''
        showResult(
          'success',
          content.trim() || JSON.stringify(response.metadata ?? {}, null, 2) || t('执行完成'),
          resultFormat(node)
        )
      } else {
        const error = response?.needsApproval
          ? t('该插件技能尚未授权，请先在设置 → 扩展管理中授权后重试')
          : response?.error || t('执行失败')
        showResult('error', String(error))
      }
    } catch (error) {
      showResult('error', error?.message || String(error))
    } finally {
      running.value = false
    }
    return
  }
  if (action.type === 'sandbox') {
    if (
      !props.pluginName ||
      !Array.isArray(props.allowedSandboxActions) ||
      !props.allowedSandboxActions.includes(action.actionId)
    ) {
      showResult('error', t('该动作引用的沙箱动作不存在'))
      return
    }
    running.value = true
    result.visible = false
    try {
      const text = action.text ? resolveValue(action.text, false) : ''
      const options = action.text ? { text } : {}
      const response: any = await pluginsRunAction(props.pluginName, action.actionId, options)
      if (response?.success) {
        const preview = typeof response.outputPreview === 'string' ? response.outputPreview.trim() : ''
        showResult('success', preview || t('执行完成'), resultFormat(node))
      } else if (response?.canceled) {
        showResult('error', t('已取消'))
      } else {
        showResult('error', String(response?.error || t('执行失败')))
      }
    } catch (error) {
      showResult('error', error?.message || String(error))
    } finally {
      running.value = false
    }
    return
  }
  showResult('error', t('不支持的界面动作'))
}
</script>

<style scoped lang="scss">
.plugin-ui {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.plugin-ui-result {
  padding: 12px;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
  background: var(--surface-muted);
}

.plugin-ui-result.is-error {
  border-color: var(--danger-color);
  color: var(--danger-color);
}

.plugin-ui-result pre {
  margin: 0;
  max-height: 240px;
  overflow: auto;
  white-space: pre-wrap;
  word-break: break-word;
  font-family: var(--font-mono);
  font-size: var(--font-size-dense);
}

.plugin-ui-result-markdown {
  color: var(--text-primary);
  font-size: var(--font-size-base, 14px);
  line-height: 1.65;
}

.plugin-ui-result-markdown :deep(h1),
.plugin-ui-result-markdown :deep(h2),
.plugin-ui-result-markdown :deep(h3),
.plugin-ui-result-markdown :deep(h4) {
  margin: 12px 0 6px;
  font-size: var(--font-size-md);
}

.plugin-ui-result-markdown :deep(p) {
  margin: 8px 0;
}

.plugin-ui-result-markdown :deep(ul),
.plugin-ui-result-markdown :deep(ol) {
  margin: 8px 0;
  padding-left: 20px;
}

.plugin-ui-result-markdown :deep(.code-block) {
  margin: 10px 0;
  padding: 10px 12px;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
  background: var(--surface);
  overflow: auto;
}
</style>
