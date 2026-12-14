<template>
  <ModalLayer :visible="visible" @close="close">
    <div class="work-overview-overlay" @click.self="close">
      <section
        role="dialog"
        aria-modal="true"
        :aria-labelledby="outputId ? 'work-output-title' : 'work-overview-title'"
        class="work-overview-dialog"
      >
        <template v-if="outputId">
          <header class="work-output-head">
            <div class="work-output-heading">
              <h2 id="work-output-title">{{ output?.title || t('未命名产物') }}</h2>
              <p v-if="output" class="work-output-meta">
                {{ outputSourceLabel(output.source) }} · {{ t(statusLabel(output.status)) }}
                <template v-if="output.updatedAt"> · {{ formatRelativeTime(output.updatedAt) }}</template>
              </p>
            </div>
            <AppButton size="xs" variant="ghost" icon :aria-label="t('关闭')" @click="close">
              <AppIcon name="close" :size="14" />
            </AppButton>
          </header>

          <div class="work-output-body">
            <p v-if="outputLoading" class="work-output-empty">{{ t('加载中...') }}</p>
            <p v-else-if="outputError" class="work-output-error">{{ outputError }}</p>
            <template v-else-if="output">
              <pre v-if="output.content" class="work-output-text">{{ output.content }}</pre>
              <p v-else class="work-output-empty">{{ t('暂无内容') }}</p>
              <ul v-if="output.files?.length" class="work-output-files">
                <li v-for="file in output.files" :key="file" :title="file">{{ file }}</li>
              </ul>
              <p v-if="output.workspace" class="work-output-workspace">
                {{ t('工作区：{path}', { path: output.workspace }) }}
              </p>
            </template>
          </div>

          <footer class="work-output-actions">
            <AppButton size="sm" :disabled="!output?.content" @click="copyOutput">{{ t('复制内容') }}</AppButton>
            <AppButton size="sm" :disabled="!output?.content" @click="sendOutput('/staging')">
              {{ t('发送到暂存架') }}
            </AppButton>
            <AppButton size="sm" :disabled="!output?.content" @click="sendOutput('/chat')">
              {{ t('发送到 AI 助手') }}
            </AppButton>
            <AppButton size="sm" :disabled="!output" @click="exportOutputShare">
              {{ t('导出运行产物资源包') }}
            </AppButton>
            <span class="work-output-spacer" />
            <AppButton
              v-if="output && output.source !== 'team-share'"
              size="sm"
              :disabled="!output"
              @click="openOutputSource"
            >
              {{ t('打开来源任务') }}
            </AppButton>
          </footer>
        </template>

        <template v-else>
          <header class="work-overview-head">
            <div class="work-overview-heading">
              <h2 id="work-overview-title">{{ t('任务总览') }}</h2>
              <p>{{ t('统一查看 AI 会话、计划任务与自动化运行') }}</p>
            </div>
            <AppButton size="xs" variant="ghost" icon :aria-label="t('关闭')" @click="close">
              <AppIcon name="close" :size="14" />
            </AppButton>
          </header>

          <div class="work-overview-body">
            <div class="work-overview-toolbar">
              <AppSelect v-model="sourceFilter" size="sm" :options="sourceOptions" />
              <AppButton size="sm" :disabled="loading" @click="loadWork(true)">{{ t('刷新') }}</AppButton>
              <AppButton size="sm" :disabled="loading || bulkExporting" @click="exportAllOutputs">
                {{ t('导出运行产物资源包') }}
              </AppButton>
              <span class="work-overview-total">{{ t('共 {count} 项', { count: total }) }}</span>
            </div>

            <p v-if="error" class="work-overview-error">{{ error }}</p>
            <div v-else-if="!loading && !items.length" class="work-overview-empty">
              <AppIcon name="layers" :size="28" />
              <p>{{ t('暂无任务') }}</p>
            </div>
            <div v-else class="work-overview-list" :class="{ 'is-loading': loading }">
              <button
                v-for="item in items"
                :key="item.id"
                type="button"
                class="work-overview-item"
                @click="openWork(item)"
              >
                <span class="work-overview-item-icon">
                  <AppIcon :name="iconFor(item.source)" />
                </span>
                <span class="work-overview-item-body">
                  <span class="work-overview-item-title">{{ item.title }}</span>
                  <span class="work-overview-item-meta">
                    {{ sourceLabel(item.source) }} · {{ t(statusLabel(item.status)) }}
                    <template v-if="item.updatedAt"> · {{ formatRelativeTime(item.updatedAt) }}</template>
                  </span>
                  <span v-if="item.workspace" class="work-overview-item-workspace">{{ item.workspace }}</span>
                </span>
                <span class="work-overview-item-status" :class="`is-${item.status}`">
                  {{ t(statusLabel(item.status)) }}
                </span>
              </button>
            </div>
            <div v-if="items.length < total" class="work-overview-more">
              <AppButton size="sm" :disabled="loading" @click="loadWork(false)">
                {{ loading ? t('加载中...') : t('加载更多') }}
              </AppButton>
            </div>
          </div>
        </template>
      </section>
    </div>
  </ModalLayer>
</template>

<script setup lang="ts">
import type { WorkOverviewDialogProps, WorkOverviewDialogEmits } from './types'
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import AppButton from '@/components/base/AppButton/AppButton.vue'
import AppIcon from '@/components/base/AppIcon/AppIcon.vue'
import AppSelect from '@/components/base/AppSelect/AppSelect.vue'
import ModalLayer from '@/components/base/ModalLayer/ModalLayer.vue'
import { sendResourceTo, useToast } from '@/composables'
import { teamShareExportOutputs, workList, workOutputsExportShare, workOutputsGet } from '@/ipc'
import { t } from '@/i18n'
import { copyToClipboard } from '@/utils/clipboard'
import { formatRelativeTime } from '@/utils/format'

const props = withDefaults(defineProps<WorkOverviewDialogProps>(), {
  visible: false,
  outputId: ''
})
const emit = defineEmits<WorkOverviewDialogEmits>()

const router = useRouter()
const toast = useToast()
const sourceFilter = ref('all')
const items = ref<any[]>([])
const total = ref(0)
const loading = ref(false)
const error = ref('')
const output = ref<any>(null)
const outputLoading = ref(false)
const outputError = ref('')
const bulkExporting = ref(false)
const WORK_PAGE_SIZE = 30
let workLoadSeq = 0

const sourceOptions = computed(() => [
  { value: 'all', label: t('全部来源') },
  { value: 'chat', label: t('AI 会话') },
  { value: 'scheduled', label: t('计划任务') },
  { value: 'automation', label: t('本地自动化') }
])

const SOURCE_LABELS = {
  chat: 'AI 会话',
  scheduled: '计划任务',
  automation: '本地自动化'
}
const STATUS_LABELS = {
  draft: '草稿',
  ready: '待运行',
  running: '运行中',
  completed: '已完成',
  failed: '失败',
  cancelled: '已取消',
  disabled: '已停用'
}

function sourceLabel(source) {
  return t(SOURCE_LABELS[source] || '任务总览')
}

function statusLabel(status) {
  return STATUS_LABELS[status] || '草稿'
}

function iconFor(source) {
  if (source === 'scheduled') return 'clock'
  if (source === 'automation') return 'zap'
  return 'message-square'
}

function outputSourceLabel(source) {
  if (source === 'chat-run') return t('AI 会话')
  if (source === 'automation-run') return t('本地自动化')
  if (source === 'team-share') return t('团队共享')
  return t('后台 Agent 任务')
}

function close() {
  emit('close')
}

async function loadWork(reset = true) {
  const seq = ++workLoadSeq
  const offset = reset ? 0 : items.value.length
  loading.value = true
  error.value = ''
  try {
    const result = await workList({
      limit: WORK_PAGE_SIZE,
      offset,
      source: sourceFilter.value === 'all' ? '' : sourceFilter.value
    })
    if (seq !== workLoadSeq) return
    if (!result?.success) {
      error.value = result?.error || t('读取任务列表失败')
      if (reset) items.value = []
      total.value = 0
      return
    }
    const next = Array.isArray(result.items) ? result.items : []
    items.value = reset ? next : [...items.value, ...next]
    total.value = Number(result.total) || items.value.length
  } catch {
    if (seq !== workLoadSeq) return
    error.value = t('读取任务列表失败')
    if (reset) items.value = []
    total.value = 0
  } finally {
    if (seq === workLoadSeq) loading.value = false
  }
}

async function loadOutput(id) {
  outputLoading.value = true
  outputError.value = ''
  output.value = null
  try {
    const result = await workOutputsGet(id)
    if (!result?.success || !result.output) {
      outputError.value = result?.error || t('未找到运行产物')
      return
    }
    output.value = result.output
  } catch {
    outputError.value = t('读取运行产物失败')
  } finally {
    outputLoading.value = false
  }
}

function openWork(item) {
  close()
  if (item.source === 'chat') {
    router.push({ path: '/chat', query: { session: item.sourceId } })
    return
  }
  if (item.source === 'scheduled') {
    router.push({ path: '/scheduled-tasks', query: { task: item.sourceId } })
    return
  }
  if (item.source === 'automation') router.push({ path: '/automation', query: { run: item.sourceId } })
}

async function copyOutput() {
  const content = output.value?.content || ''
  if (!content) return
  const ok = await copyToClipboard(content)
  if (ok) toast.showSuccess(t('已复制到剪贴板'))
  else toast.showError(t('复制失败'))
}

function sendOutput(path) {
  const value = output.value
  if (!value?.content) return
  const sent = sendResourceTo({ kind: 'text', text: value.content, title: value.title }, path)
  if (!sent) {
    toast.showError(t('不支持发送到该目标'))
    return
  }
  close()
}

function openOutputSource() {
  const value = output.value
  if (!value) return
  close()
  if (value.source === 'chat-run') router.push({ path: '/chat', query: { session: value.sourceId } })
  else if (value.source === 'automation-run') router.push({ path: '/automation', query: { run: value.sourceId || '' } })
  else if (value.source === 'agent-task')
    router.push({ path: '/scheduled-tasks', query: { task: value.sourceId || '' } })
}

async function exportOutputShare() {
  const value = output.value
  if (!value?.id) return
  try {
    const result = await workOutputsExportShare(value.id)
    if (result?.canceled) return
    if (!result?.success) {
      toast.showError(result?.error || t('导出运行产物资源包失败'))
      return
    }
    toast.showSuccess(t('已导出运行产物资源包'))
  } catch {
    toast.showError(t('导出运行产物资源包失败'))
  }
}

async function exportAllOutputs() {
  if (bulkExporting.value) return
  bulkExporting.value = true
  try {
    const result = await teamShareExportOutputs()
    if (result?.canceled) return
    if (!result?.success) {
      toast.showError(result?.error || t('导出运行产物资源包失败'))
      return
    }
    toast.showSuccess(t('已导出运行产物资源包'))
  } catch {
    toast.showError(t('导出运行产物资源包失败'))
  } finally {
    bulkExporting.value = false
  }
}

watch(sourceFilter, () => {
  if (props.visible && !props.outputId) loadWork()
})

watch(
  () => [props.visible, props.outputId],
  (values) => {
    const visible = Boolean(values[0])
    if (!visible) return
    const id = String(values[1] || '')
    if (id) loadOutput(id)
    else {
      output.value = null
      loadWork()
    }
  },
  { immediate: true }
)
</script>

<style scoped lang="scss">
.work-overview-overlay {
  position: fixed;
  inset: 0;
  z-index: 9999;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: var(--overlay-bg);
  backdrop-filter: blur(4px);
}

.work-overview-dialog {
  display: flex;
  flex-direction: column;
  width: min(720px, 92vw);
  max-height: min(720px, 86vh);
  overflow: hidden;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  background: var(--surface);
  box-shadow: var(--shadow-lg);
}

.work-overview-head,
.work-output-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 16px;
  border-bottom: 1px solid var(--border-color);
}

.work-overview-heading,
.work-output-heading {
  min-width: 0;
}

.work-overview-heading h2,
.work-output-heading h2 {
  margin: 0 0 4px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--font-size-md);
}

.work-overview-heading p,
.work-output-meta,
.work-output-workspace {
  margin: 0;
  color: var(--text-tertiary);
  font-size: var(--font-size-dense);
}

.work-overview-body {
  display: flex;
  flex: 1;
  min-height: 0;
  flex-direction: column;
  gap: 12px;
  padding: 14px 16px;
  overflow: auto;
}

.work-overview-toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.work-overview-total {
  color: var(--text-tertiary);
  font-size: var(--font-size-dense);
}

.work-overview-error {
  margin: 0;
  padding: 8px 10px;
  border: 1px solid rgba(var(--error-rgb), 0.25);
  border-radius: var(--radius-sm);
  background: rgba(var(--error-rgb), 0.08);
  color: var(--error-color);
  font-size: var(--font-size-dense);
}

.work-overview-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 40px 16px;
  border: 1px dashed var(--border-color);
  border-radius: var(--radius-md);
  color: var(--text-tertiary);
}

.work-overview-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.work-overview-list.is-loading {
  opacity: 0.6;
}

.work-overview-more {
  display: flex;
  justify-content: center;
  padding-top: 10px;
}

.work-overview-item {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  width: 100%;
  padding: 10px 12px;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: inherit;
  text-align: left;
  cursor: pointer;
}

.work-overview-item:hover {
  border-color: var(--accent-color);
  background: var(--surface-hover);
}

.work-overview-item-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  flex: none;
  border-radius: var(--radius-sm);
  background: var(--surface-muted);
  color: var(--text-secondary);
}

.work-overview-item-body {
  display: flex;
  flex: 1;
  min-width: 0;
  flex-direction: column;
  gap: 2px;
}

.work-overview-item-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-primary);
  font-size: var(--font-size-base, 14px);
}

.work-overview-item-meta,
.work-overview-item-workspace {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-tertiary);
  font-size: var(--font-size-dense);
}

.work-overview-item-status {
  flex: none;
  padding: 2px 6px;
  border: 1px solid var(--border-color);
  border-radius: 999px;
  color: var(--text-tertiary);
  font-size: var(--font-size-dense);
}

.work-overview-item-status.is-running,
.work-overview-item-status.is-ready {
  border-color: rgba(var(--accent-rgb), 0.35);
  color: var(--accent-color);
}

.work-overview-item-status.is-completed {
  border-color: rgba(var(--success-rgb), 0.35);
  color: var(--success-dark);
}

.work-overview-item-status.is-failed {
  border-color: rgba(var(--error-rgb), 0.35);
  color: var(--error-color);
}

.work-output-body {
  display: flex;
  flex: 1;
  min-height: 0;
  flex-direction: column;
  gap: 10px;
  padding: 14px 16px;
  overflow: auto;
}

.work-output-text {
  margin: 0;
  padding: 10px 12px;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
  background: var(--surface-muted);
  color: var(--text-primary);
  font-family: var(--font-mono);
  font-size: var(--font-size-dense);
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-word;
}

.work-output-files {
  margin: 0;
  padding-left: 18px;
  color: var(--text-secondary);
  font-size: var(--font-size-dense);
}

.work-output-empty,
.work-output-error {
  margin: 0;
  color: var(--text-tertiary);
  font-size: var(--font-size-dense);
}

.work-output-error {
  color: var(--error-color);
}

.work-output-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  padding: 12px 16px;
  border-top: 1px solid var(--border-color);
}

.work-output-spacer {
  flex: 1;
}
</style>
