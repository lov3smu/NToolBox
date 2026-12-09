<template>
  <div
    v-if="explainDialog.show"
    v-modal-shell="closeExplainDialog"
    class="dialog-overlay"
    @click.self="closeExplainDialog"
  >
    <div class="dialog dialog-wide">
      <div class="dialog-header">
        <h3>{{ t('执行计划') }}</h3>
        <AppButton icon size="sm" :title="t('关闭')" @click="closeExplainDialog">
          <AppIcon name="close" />
        </AppButton>
      </div>
      <div class="dialog-content explain-dialog-content">
        <div v-if="explainDialog.loading" class="explain-loading">{{ t('正在分析执行计划...') }}</div>
        <div v-else-if="!explainDialog.result" class="explain-empty">{{ t('没有执行计划数据') }}</div>
        <template v-else>
          <div v-if="!explainDialog.result.success" class="dialog-alert error">
            {{ explainDialog.result.error }}
          </div>
          <template v-else>
            <div class="dialog-tabs explain-tabs">
              <div v-if="planTree" :class="['dialog-tab', { active: viewMode === 'tree' }]" @click="viewMode = 'tree'">
                {{ t('可视化') }}
              </div>
              <div
                v-if="explainRows.length"
                :class="['dialog-tab', { active: viewMode === 'table' }]"
                @click="viewMode = 'table'"
              >
                {{ t('表格') }}
              </div>
              <div
                v-if="assertions"
                :class="['dialog-tab', { active: viewMode === 'advice' }]"
                @click="viewMode = 'advice'"
              >
                {{ t('建议') }}
                <span v-if="advice.items.length" class="explain-advice-badge">{{ advice.items.length }}</span>
              </div>
              <div
                v-if="explainDialog.result.json"
                :class="['dialog-tab', { active: viewMode === 'json' }]"
                @click="viewMode = 'json'"
              >
                JSON
              </div>
            </div>
            <div v-if="viewMode === 'tree'" class="explain-tree">
              <ExplainPlanNode v-if="planTree" :node="planTree" />
              <div v-else class="explain-empty">{{ t('当前引擎不支持可视化执行计划') }}</div>
            </div>
            <div v-else-if="viewMode === 'table'" class="explain-table-scroll">
              <table class="result-table explain-table">
                <thead>
                  <tr>
                    <th v-for="field in explainFields" :key="field">{{ field }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="(row, index) in explainRows" :key="index">
                    <td v-for="field in explainFields" :key="field">{{ formatValue(row[field]) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div v-else-if="viewMode === 'advice'" class="explain-advice">
              <div
                v-for="(item, index) in advice.items"
                :key="`${item.code}-${item.table}-${index}`"
                class="advice-item"
              >
                <div class="advice-item-head">
                  <span class="advice-item-title">{{ adviceTitle(item) }}</span>
                  <span v-if="item.rows" class="advice-item-meta">
                    {{ t('扫描约 {rows} 行', { rows: item.rows.toLocaleString() }) }}
                  </span>
                </div>
                <p class="advice-item-desc">{{ adviceDetail(item) }}</p>
                <div v-if="item.ddl" class="advice-ddl">
                  <pre class="sql-preview-block">{{ item.ddl }}</pre>
                  <AppButton size="xs" @click="copySql(item.ddl)">{{ t('复制 DDL') }}</AppButton>
                </div>
              </div>
              <div v-for="note in advice.notes" :key="String(note)" class="advice-note">
                <AppIcon name="info" :size="14" />
                <span>{{ adviceNote(note) }}</span>
              </div>
              <div v-if="!advice.items.length && !advice.notes.length" class="explain-empty">
                {{ t('未发现明显的索引问题') }}
              </div>
            </div>
            <div v-else class="explain-json-plain">
              <pre class="sql-preview-block">{{ formatJson(explainDialog.result.json) }}</pre>
            </div>
          </template>
        </template>
      </div>
      <div class="dialog-footer">
        <div class="dialog-footer-left">
          <AppButton
            :disabled="!explainDialog.result?.success"
            @click="copySql(explainDialog.result?.json ? formatJson(explainDialog.result.json) : '')"
          >
            {{ t('复制 JSON') }}
          </AppButton>
          <AppButton :disabled="!explainDialog.result?.success" @click="aiVisible = true">
            <AppIcon name="sparkles" :size="14" />
            {{ t('AI 解读') }}
          </AppButton>
        </div>
        <AppButton variant="primary" @click="closeExplainDialog">{{ t('关闭') }}</AppButton>
      </div>
    </div>

    <InlineAiDialog
      :visible="aiVisible"
      :text="aiText"
      context="code"
      :apply-label="t('复制建议')"
      @apply="copySql"
      @close="aiVisible = false"
    />
  </div>
</template>

<script setup lang="ts">
import { t } from '@/i18n'
import { buildExplainPlan } from '@shared/explainPlan'
import { buildExplainAdvice } from '@shared/explainAdvice'
import { INLINE_AI_MAX_CHARS } from '@shared/inlineAi'
import { computed, inject, ref, watch } from 'vue'

import { AppIcon, AppButton, InlineAiDialog } from '@/components'
import ExplainPlanNode from './ExplainPlanNode.vue'
const databaseStore: any = inject('database')
const { closeExplainDialog, copySql, explainDialog } = databaseStore

const explainRows = computed(() => explainDialog.value.result?.rows || [])

const planTree = computed(() => {
  const result = explainDialog.value.result
  if (!result?.success) return null
  return buildExplainPlan(result.json, result.rows)
})

const advice = computed(() => {
  const result = explainDialog.value.result
  if (!result?.success) return { items: [], notes: [] }
  return buildExplainAdvice(result.json, result.rows)
})

const assertions = computed(() => advice.value.items.length > 0 || advice.value.notes.length > 0)

const explainFields = computed(() => {
  const first = explainRows.value[0]
  return first ? Object.keys(first) : []
})

const viewMode = ref('tree')
const aiVisible = ref(false)

const aiText = computed(() => {
  const result = explainDialog.value.result
  if (!result?.success) return ''
  const lines = []
  if (planTree.value) {
    const walk = (node, depth) => {
      if (!node || lines.length >= 200) return
      const metrics = (node.metrics || []).map((metric) => `${metric.label}: ${metric.value}`).join(', ')
      const tag = node.tag ? ` [${node.tag}]` : ''
      lines.push(`${'  '.repeat(depth)}- ${node.title}${tag}${metrics ? ` (${metrics})` : ''}`)
      ;(node.children || []).forEach((child) => walk(child, depth + 1))
    }
    walk(planTree.value, 0)
    if (advice.value.items.length) {
      lines.push('', '索引建议：')
      for (const item of advice.value.items) {
        lines.push(`- ${item.table}${item.ddl ? `：${item.ddl}` : ''}`)
      }
    }
  } else {
    lines.push(formatJson(result.json))
  }
  return lines.join('\n').slice(0, INLINE_AI_MAX_CHARS)
})

watch(
  () => explainDialog.value.result,
  (result) => {
    if (!result) return
    if (planTree.value) viewMode.value = 'tree'
    else if (explainRows.value.length) viewMode.value = 'table'
    else if (assertions.value) viewMode.value = 'advice'
    else viewMode.value = 'json'
  },
  { immediate: true }
)

function formatJson(value) {
  return JSON.stringify(value, null, 2)
}

function formatValue(value) {
  if (value === null || value === undefined) return 'NULL'
  return String(value)
}

function adviceTitle(item) {
  return t('{table} 全表扫描', { table: item.table })
}

function adviceDetail(item) {
  if (item.columns.length) {
    return t('过滤条件中的 {columns} 未命中索引，建议按下列语句建立索引。', {
      columns: item.columns.join(', ')
    })
  }
  if (item.code === 'sqlite-scan') {
    return t('SQLite 计划显示全表扫描，建议为 WHERE / JOIN 使用的列建立索引。')
  }
  return t('未从计划中解析出过滤列，请检查 WHERE / JOIN 条件与现有索引。')
}

function adviceNote(note) {
  if (note === 'filesort') return t('查询使用了文件排序（filesort），可考虑为排序或分组列建立索引。')
  if (note === 'temporary') return t('查询使用了临时表，常见于 GROUP BY、DISTINCT 或子查询。')
  if (note === 'disk-sort') return t('排序在磁盘上完成，可优化排序数据量或调整数据库内存参数。')
  return note
}
</script>
