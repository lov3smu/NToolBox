<template>
  <DialogShell :show="exportDialog.show" @close="closeExportDialog">
    <template #header>
      <h3>{{ t('导出数据 ·') }} {{ exportDialog.tab?.tableName || t('查询结果') }}</h3>
    </template>

    <div class="dialog-content export-dialog-content">
      <div class="export-group">
        <label>{{ t('导出格式') }}</label>
        <div class="export-format-group">
          <RadioOption
            v-for="item in formats"
            :key="item.value"
            v-model="exportDialog.format"
            class="export-format-item"
            name="export-format"
            :value="item.value"
          >
            {{ item.label }}
          </RadioOption>
        </div>
      </div>
      <div v-if="exportDialog.tab?.type === 'table'" class="export-group">
        <label>{{ t('导出范围') }}</label>
        <div class="export-format-group">
          <RadioOption
            v-if="exportDialog.format !== 'html'"
            v-model="exportDialog.scope"
            class="export-format-item"
            name="export-scope"
            value="all"
          >
            {{ t('全部数据（应用当前筛选）') }}
          </RadioOption>
          <RadioOption v-model="exportDialog.scope" class="export-format-item" name="export-scope" value="page">
            {{ t('当前页数据') }}
          </RadioOption>
          <RadioOption
            v-if="selectedRowCount > 0"
            v-model="exportDialog.scope"
            class="export-format-item"
            name="export-scope"
            value="selection"
          >
            {{ t('选中行（{p0} 行）', { p0: selectedRowCount }) }}
          </RadioOption>
        </div>
      </div>
      <div
        v-if="exportDialog.format === 'sql' && exportDialog.tab?.type === 'table' && exportDialog.scope === 'all'"
        class="export-group"
      >
        <label class="checkbox-label-inline">
          <AppCheckbox v-model="exportDialog.includeStructure" />
          <span>{{ t('包含表结构（DROP + CREATE TABLE）') }}</span>
        </label>
      </div>
      <div v-if="exportDialog.format === 'html'" class="export-group">
        <label>{{ t('报告选项') }}</label>
        <div class="export-csv-grid">
          <label class="export-csv-field">
            <span>{{ t('图表类型') }}</span>
            <AppSelect
              v-model="exportDialog.reportChartType"
              size="sm"
              :options="chartTypeOptions"
              @update:model-value="onReportFieldsChange"
            />
          </label>
          <label class="export-csv-field">
            <span>{{ t('分类字段') }}</span>
            <AppSelect
              v-model="exportDialog.reportLabelField"
              size="sm"
              :options="labelFieldOptions"
              :disabled="!labelFieldOptions.length"
            />
          </label>
          <label class="export-csv-field">
            <span>{{ t('数值字段') }}</span>
            <AppSelect
              v-model="exportDialog.reportValueField"
              size="sm"
              :options="valueFieldOptions"
              :disabled="!valueFieldOptions.length"
              @update:model-value="onReportFieldsChange"
            />
          </label>
          <label class="checkbox-label-inline">
            <AppCheckbox v-model="exportDialog.reportIncludeTable" />
            <span>{{ t('包含数据表格') }}</span>
          </label>
        </div>
        <p v-if="!valueFieldOptions.length" class="export-hint">{{ t('当前结果没有可绘制的数值列') }}</p>
        <p class="export-hint">
          {{ t('HTML 报告将基于当前页或选中行生成，包含图表与数据表格，不含脚本。') }}
        </p>
      </div>
      <div v-if="exportDialog.format === 'csv'" class="export-group">
        <label>{{ t('CSV 选项') }}</label>
        <div class="export-csv-grid">
          <label class="export-csv-field">
            <span>{{ t('分隔符') }}</span>
            <AppSelect
              v-model="exportDialog.delimiter"
              size="sm"
              :options="delimiterOptions.map((item) => ({ value: item.value, label: t(item.label) }))"
            />
          </label>
          <label class="export-csv-field">
            <span>{{ t('编码') }}</span>
            <AppSelect
              v-model="exportDialog.encoding"
              size="sm"
              :options="encodingOptions.map((item) => ({ value: item.value, label: t(item.label) }))"
            />
          </label>
          <label class="checkbox-label-inline">
            <AppCheckbox v-model="exportDialog.header" />
            <span>{{ t('包含表头行') }}</span>
          </label>
        </div>
      </div>
      <div class="export-group">
        <label>{{ t('数据脱敏') }}</label>
        <div class="mask-preset-group">
          <button
            v-for="preset in MASK_PRESETS"
            :key="preset.key"
            type="button"
            :class="['mask-preset-chip', { active: exportDialog.maskPresets.includes(preset.key) }]"
            :aria-pressed="exportDialog.maskPresets.includes(preset.key)"
            :disabled="exportDialog.exporting"
            @click="toggleMaskPreset(preset.key)"
          >
            {{ t(preset.label) }}
          </button>
        </div>
        <p class="export-hint">{{ t('仅影响导出文件：按字段名关键词匹配，命中的列写入掩码。') }}</p>
      </div>
      <p class="export-hint">
        {{
          exportDialog.scope === 'all' && exportDialog.tab?.type === 'table' && exportDialog.format !== 'html'
            ? t('将导出符合条件的全部数据，最多 {p0} 行，超过部分会被截断。', { p0: exportMaxRows })
            : exportDialog.scope === 'selection'
              ? t('将导出选中的 {p0} 行数据。', { p0: selectedRowCount })
              : t('将导出当前页面显示的数据。')
        }}
      </p>
    </div>
    <div class="dialog-footer">
      <AppButton :disabled="exportDialog.exporting" @click="closeExportDialog">
        {{ t('取消') }}
      </AppButton>
      <AppButton variant="primary" :disabled="exportDialog.exporting" @click="executeExport">
        {{ exportDialog.exporting ? t('导出中...') : t('导出') }}
      </AppButton>
    </div>
  </DialogShell>
</template>

<script setup lang="ts">
import DialogShell from './DialogShell.vue'
import { t } from '@/i18n'
import { computed, inject, watch } from 'vue'
import { MASK_PRESETS } from '@shared/dataMasking'
import { numericReportFields, reportFieldNames } from '@shared/databaseReport'
import { DATABASE_EXPORT_DELIMITER_OPTIONS, DATABASE_EXPORT_ENCODING_OPTIONS } from '@shared/databaseClient'
import { RadioOption, AppButton, AppSelect, AppCheckbox } from '@/components'

const databaseStore: any = inject('database')
const { closeExportDialog, executeExport, exportDialog, exportMaxRows } = databaseStore

const selectedRowCount = computed(() => Object.keys(exportDialog.value.tab?.selectedRows || {}).length)

const formats = [
  { value: 'csv', label: 'CSV' },
  { value: 'json', label: 'JSON' },
  { value: 'sql', label: 'SQL' },
  { value: 'markdown', label: 'Markdown' },
  { value: 'html', label: 'HTML 报告' }
]

const delimiterOptions = DATABASE_EXPORT_DELIMITER_OPTIONS
const encodingOptions = DATABASE_EXPORT_ENCODING_OPTIONS

const chartTypeOptions = computed(() => [
  { value: 'bar', label: t('柱状图') },
  { value: 'line', label: t('折线图') },
  { value: 'pie', label: t('饼图') }
])

const labelFields = computed(() => {
  const tab = exportDialog.value.tab
  return reportFieldNames(tab?.queryResult?.fields || [])
})

const labelFieldOptions = computed(() => labelFields.value.map((name) => ({ value: name, label: name })))

const valueFieldOptions = computed(() => {
  const tab = exportDialog.value.tab
  return numericReportFields(tab?.queryResult?.fields || [], tab?.queryResult?.rows || []).map((name) => ({
    value: name,
    label: name
  }))
})

function onReportFieldsChange() {
  const labelOptions = labelFields.value
  const numericOptions = valueFieldOptions.value
  if (!labelOptions.includes(exportDialog.value.reportLabelField)) {
    exportDialog.value.reportLabelField = labelOptions[0] || ''
  }
  if (!numericOptions.includes(exportDialog.value.reportValueField)) {
    exportDialog.value.reportValueField =
      numericOptions.find((name) => name !== exportDialog.value.reportLabelField) || ''
  }
}

watch(
  () => exportDialog.value.format,
  (format) => {
    if (format === 'html' && exportDialog.value.scope === 'all') {
      exportDialog.value.scope = exportDialog.value.tab?.type === 'table' ? 'page' : exportDialog.value.scope
    }
  }
)

function toggleMaskPreset(key) {
  const list = exportDialog.value.maskPresets
  const index = list.indexOf(key)
  if (index >= 0) list.splice(index, 1)
  else list.push(key)
}
</script>
