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
        </div>
        <AppButton variant="primary" @click="closeExplainDialog">{{ t('关闭') }}</AppButton>
      </div>
    </div>
  </div>
</template>

<script setup>
import { t } from '@/i18n'
import { buildExplainPlan } from '@shared/explainPlan'
import { computed, inject, ref, watch } from 'vue'

import AppIcon from '@/components/AppIcon.vue'
import AppButton from '@/components/AppButton.vue'
import ExplainPlanNode from './ExplainPlanNode.vue'
const databaseStore = inject('database')
const { closeExplainDialog, copySql, explainDialog } = databaseStore

const explainRows = computed(() => explainDialog.value.result?.rows || [])

const planTree = computed(() => {
  const result = explainDialog.value.result
  if (!result?.success) return null
  return buildExplainPlan(result.json, result.rows)
})

const explainFields = computed(() => {
  const first = explainRows.value[0]
  return first ? Object.keys(first) : []
})

const viewMode = ref('tree')

watch(
  () => explainDialog.value.result,
  (result) => {
    if (!result) return
    if (planTree.value) viewMode.value = 'tree'
    else if (explainRows.value.length) viewMode.value = 'table'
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
</script>
