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
          <RadioOption v-model="exportDialog.scope" class="export-format-item" name="export-scope" value="all">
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
          exportDialog.scope === 'all' && exportDialog.tab?.type === 'table'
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
import { computed, inject } from 'vue'
import { MASK_PRESETS } from '@shared/dataMasking'
import { DATABASE_EXPORT_DELIMITER_OPTIONS, DATABASE_EXPORT_ENCODING_OPTIONS } from '@shared/databaseClient'
import { RadioOption, AppButton, AppSelect, AppCheckbox } from '@/components'

const databaseStore: any = inject('database')
const { closeExportDialog, executeExport, exportDialog, exportMaxRows } = databaseStore

const selectedRowCount = computed(() => Object.keys(exportDialog.value.tab?.selectedRows || {}).length)

const formats = [
  { value: 'csv', label: 'CSV' },
  { value: 'json', label: 'JSON' },
  { value: 'sql', label: 'SQL' },
  { value: 'markdown', label: 'Markdown' }
]

const delimiterOptions = DATABASE_EXPORT_DELIMITER_OPTIONS
const encodingOptions = DATABASE_EXPORT_ENCODING_OPTIONS

function toggleMaskPreset(key) {
  const list = exportDialog.value.maskPresets
  const index = list.indexOf(key)
  if (index >= 0) list.splice(index, 1)
  else list.push(key)
}
</script>
