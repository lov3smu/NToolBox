<template>
  <div v-if="kind || guides.length" class="result-card" :class="`is-${kind || 'guide'}`">
    <div class="result-card-head">
      <span class="result-card-title">{{ title }}</span>
      <span class="result-card-meta">
        <span v-for="(chip, chipIndex) in chips" :key="chipIndex">{{ chip }}</span>
      </span>
    </div>
    <ul v-if="kind === 'subtasks'" class="result-card-subtasks">
      <li
        v-for="(entry, entryIndex) in subtasks"
        :key="entry.id || entryIndex"
        :class="`is-${entry.status || 'pending'}`"
      >
        <div class="subtask-head">
          <span class="subtask-dot" />
          <span class="subtask-index">#{{ Number(entryIndex) + 1 }}</span>
          <span class="subtask-status">{{ subtaskStatusLabel(entry.status) }}</span>
          <span v-if="entry.durationMs" class="subtask-duration">{{ formatDurationMs(entry.durationMs) }}</span>
        </div>
        <div class="subtask-task">{{ entry.task || t('子智能体任务') }}</div>
        <pre v-if="entry.output" class="subtask-output">{{ entry.output }}</pre>
        <div v-else-if="entry.error" class="subtask-error">{{ entry.error }}</div>
      </li>
    </ul>
    <div v-else-if="kind === 'table'" class="result-card-table-wrap">
      <table class="result-card-table">
        <thead>
          <tr>
            <th v-for="field in columns" :key="field">{{ field }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(row, rowIndex) in visibleRows" :key="rowIndex">
            <td v-for="field in columns" :key="field" :title="cellText(row, field)">{{ cellText(row, field) }}</td>
          </tr>
        </tbody>
      </table>
      <p v-if="hasMoreRows" class="result-card-foot">
        {{ t('共 {total} 行，显示前 {shown} 行', { total: rows.length, shown: MAX_ROWS }) }}
      </p>
    </div>
    <div v-else-if="kind === 'links'" class="result-card-links">
      <button
        v-for="(item, itemIndex) in links"
        :key="`${itemIndex}-${item.url}`"
        type="button"
        class="result-link"
        @click="openLink(item.url)"
      >
        <span class="result-link-title">{{ item.title || item.url }}</span>
        <span class="result-link-url">{{ item.url }}</span>
        <span v-if="item.snippet" class="result-link-snippet">{{ item.snippet }}</span>
      </button>
    </div>
    <ul v-else-if="kind === 'citations'" class="result-card-citations">
      <li v-for="citation in citations" :key="citation.id || `${citation.path}:${citation.line}`">
        <div class="citation-head">
          <span class="citation-label">{{ citation.label || citation.path }}</span>
          <span class="citation-source">{{ citation.sourceLabel }}</span>
          <span class="citation-line">{{ t('第 {line} 行', { line: citation.line || 1 }) }}</span>
        </div>
        <div class="citation-path" :title="citation.path">{{ citation.path }}</div>
        <p class="citation-excerpt">{{ citation.excerpt }}</p>
      </li>
    </ul>
    <ul v-else-if="kind === 'files'" class="result-card-files">
      <li v-for="file in files" :key="file">{{ file }}</li>
    </ul>
    <div v-if="guides.length" class="result-card-guides">
      <button
        v-for="(guide, guideIndex) in guides"
        :key="`${guideIndex}-${guide.path}`"
        type="button"
        class="result-guide"
        @click="openGuide(guide)"
      >
        <span class="result-guide-label">{{ t(guide.label) }}</span>
        <span class="result-guide-path">{{ guide.page ? `/${guide.page}` : guide.path }}</span>
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { openExternal } from '@/ipc'
import { t } from '@/i18n'
import { formatDurationMs } from '@shared/format'
import { normalizeToolGuide } from '@shared/toolLinks'

const props = defineProps({
  metadata: { type: Object as any, default: null }
})

const MAX_ROWS = 8
const MAX_CELL_CHARS = 80

const router = useRouter()

const rows = computed(() => (Array.isArray(props.metadata?.rows) ? props.metadata.rows : []))
const subtasks = computed(() =>
  Array.isArray(props.metadata?.subtasks)
    ? props.metadata.subtasks.filter((item) => item && typeof item === 'object')
    : []
)
const guides = computed(() => {
  const list = []
  if (props.metadata?.guide) list.push(props.metadata.guide)
  if (Array.isArray(props.metadata?.guides)) list.push(...props.metadata.guides)
  const seen = new Set()
  return list
    .map((item) => normalizeToolGuide(item))
    .filter((guide) => {
      if (!guide || seen.has(guide.path)) return false
      seen.add(guide.path)
      return true
    })
})
const links = computed(() =>
  (Array.isArray(props.metadata?.results) ? props.metadata.results : []).filter(
    (item) => item && typeof item.url === 'string' && item.url
  )
)
const files = computed(() =>
  (Array.isArray(props.metadata?.files) ? props.metadata.files : [])
    .map((item) => (typeof item === 'string' ? item : item?.name || item?.path || ''))
    .filter(Boolean)
)
const citations = computed(() =>
  (Array.isArray(props.metadata?.citations) ? props.metadata.citations : []).filter(
    (item) => item && typeof item === 'object' && typeof item.path === 'string' && item.path
  )
)

const columns = computed(() => {
  const fields = Array.isArray(props.metadata?.fields) ? props.metadata.fields : []
  const declared = fields.map((field) => (typeof field === 'string' ? field : field?.name)).filter(Boolean)
  if (declared.length) return declared
  const first = rows.value.find((row) => row && typeof row === 'object')
  return first ? Object.keys(first) : []
})

const kind = computed(() => {
  if (subtasks.value.length) return 'subtasks'
  if (rows.value.length && columns.value.length) return 'table'
  if (links.value.length) return 'links'
  if (citations.value.length) return 'citations'
  if (files.value.length) return 'files'
  return ''
})

const title = computed(() => {
  if (kind.value === 'subtasks') return t('子任务汇总')
  if (kind.value === 'table') return t('查询结果')
  if (kind.value === 'links') return t('搜索结果')
  if (kind.value === 'citations') return t('知识库引用')
  if (kind.value === 'files') return t('产出文件')
  return t('在工具页中继续配置')
})

const chips = computed(() => {
  const list = []
  if (kind.value === 'subtasks') {
    const succeeded = subtasks.value.filter((entry) => entry.status === 'success').length
    list.push(t('{count} 个子任务', { count: subtasks.value.length }))
    list.push(t('{count} 个成功', { count: succeeded }))
    if (props.metadata?.totalTokens) list.push(t('Token 用量 {count}', { count: props.metadata.totalTokens }))
    if (props.metadata?.durationMs) {
      list.push(t('耗时 {value}', { value: formatDurationMs(props.metadata.durationMs) }))
    }
  } else if (kind.value === 'table') {
    list.push(t('{count} 行', { count: props.metadata?.rowCount ?? rows.value.length }))
    if (props.metadata?.duration) list.push(t('耗时 {value}', { value: formatDurationMs(props.metadata.duration) }))
  } else if (kind.value === 'links') {
    list.push(t('{count} 条结果', { count: links.value.length }))
    if (props.metadata?.engine) list.push(String(props.metadata.engine))
  } else if (kind.value === 'citations') {
    list.push(t('{count} 条引用', { count: citations.value.length }))
    if (props.metadata?.index?.partial) list.push(t('索引不完整'))
  } else if (kind.value === 'files') {
    list.push(t('{count} 个文件', { count: files.value.length }))
    if (typeof props.metadata?.exitCode === 'number') {
      list.push(t('退出码 {value}', { value: props.metadata.exitCode }))
    }
  }
  if (guides.value.length) list.push(t('{count} 个配置入口', { count: guides.value.length }))
  return list
})

const visibleRows = computed(() => rows.value.slice(0, MAX_ROWS))
const hasMoreRows = computed(() => rows.value.length > MAX_ROWS)

function cellText(row, field) {
  const value = row?.[field]
  if (value === null || value === undefined) return '—'
  const text = typeof value === 'object' ? JSON.stringify(value) : String(value)
  return text.length > MAX_CELL_CHARS ? `${text.slice(0, MAX_CELL_CHARS)}…` : text
}

function openLink(url) {
  if (/^https?:\/\//i.test(url || '')) openExternal(url)
}

function openGuide(guide) {
  if (guide?.path) router.push(guide.path)
}

function subtaskStatusLabel(status) {
  if (status === 'success') return t('成功')
  if (status === 'error') return t('失败')
  if (status === 'timeout') return t('超时')
  if (status === 'budget') return t('预算不足')
  if (status === 'cancelled') return t('已取消')
  if (status === 'running') return t('执行中')
  return t('未执行')
}
</script>
