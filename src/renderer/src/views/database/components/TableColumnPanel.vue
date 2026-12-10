<template>
  <div v-if="show" class="table-column-panel">
    <div class="filter-section-head">
      <span class="filter-section-title">{{ t('列显示') }}</span>
      <span class="filter-section-hint">{{ visibleCount }} / {{ allFields.length }} {{ t('列可见') }}</span>
      <AppButton size="sm" :disabled="!hiddenCount" @click="$emit('show-all')">
        {{ t('全部显示') }}
      </AppButton>
      <AppButton size="sm" @click="$emit('reset-widths')">{{ t('重置列宽') }}</AppButton>
    </div>
    <div class="column-toggle-list">
      <label v-for="fieldName in allFields" :key="fieldName" class="column-toggle-item">
        <AppCheckbox
          :model-value="!isFieldHidden(tab, fieldName)"
          :disabled="visibleCount === 1 && !isFieldHidden(tab, fieldName)"
          @change="$emit('toggle', fieldName)"
        />
        <span class="column-toggle-name" :title="fieldName">{{ fieldName }}</span>
        <span class="column-toggle-type">{{ columnMeta(fieldName)?.columnType }}</span>
      </label>
    </div>
    <div class="column-panel-footer">
      <label class="column-freeze-group">
        <span>{{ t('冻结列') }}</span>
        <AppSelect
          :model-value="tab.frozenCount || 0"
          size="sm"
          :options="freezeOptions"
          @change="(v) => $emit('set-frozen', v)"
        />
      </label>
      <span class="filter-section-hint">{{ t('拖动表头右侧边缘可调整列宽，按表记忆；右键单元格可按值快速筛选') }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { t } from '@/i18n'
import { AppButton, AppSelect, AppCheckbox } from '@/components'

defineProps({
  show: { type: Boolean, default: false },
  tab: { type: Object as any, required: true },
  allFields: { type: Array as any, default: () => [] },
  visibleCount: { type: Number, default: 0 },
  hiddenCount: { type: Number, default: 0 },
  columnMeta: { type: Function as any, required: true },
  freezeOptions: { type: Array as any, default: () => [] },
  isFieldHidden: { type: Function as any, required: true }
})

defineEmits(['show-all', 'reset-widths', 'toggle', 'set-frozen'])
</script>
