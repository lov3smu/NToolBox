<template>
  <div v-if="tab.filterSortOpen" class="table-filter-panel">
    <div class="filter-panel-section">
      <div class="filter-section-head">
        <span class="filter-section-title">{{ t('筛选条件') }}</span>
        <span v-if="!tab.filters.length" class="filter-section-hint">{{
          t('暂无筛选条件，可按字段过滤当前表数据')
        }}</span>
        <span v-else class="filter-section-hint">{{ t('条件按顺序组合，可添加分组实现嵌套') }}</span>
        <span v-if="activeFilterCount" class="filter-section-badge">{{ activeFilterCount }}</span>
      </div>
      <FilterGroupEditor
        :tab="tab"
        :nodes="tab.filters"
        :field-options="fieldOptions"
        :connector-options="connectorOptions"
        :operator-options-for="operatorOptionsFor"
        :placeholder-for="filterPlaceholder"
        :register-input="registerInput"
        :on-field-change="onFieldChange"
      />
      <div class="table-filter-actions">
        <AppButton variant="primary" size="sm" :disabled="tab.executing" @click="$emit('apply')">
          {{ t('应用筛选') }}
        </AppButton>
        <AppButton size="sm" :disabled="tab.executing" @click="$emit('reset')">
          {{ t('重置全部') }}
        </AppButton>
        <span class="filter-action-hint">{{ t('输入后按回车可直接应用') }}</span>
        <span v-if="expressionText" class="filter-expression-preview" :title="expressionText">
          {{ expressionText }}
        </span>
      </div>
    </div>

    <div class="filter-panel-section filter-sort-section">
      <div class="filter-section-head">
        <span class="filter-section-title">{{ t('排序') }}</span>
        <span class="filter-section-hint">{{ t('点击表头切换排序，Shift + 点击可追加多列排序') }}</span>
        <AppButton
          class="filter-add-btn"
          size="sm"
          :disabled="!nextSortField"
          :title="nextSortField ? t('添加下一列排序') : t('所有字段均已参与排序')"
          @click="$emit('add-sort', nextSortField)"
        >
          {{ t('添加排序') }}
        </AppButton>
        <AppButton v-if="tab.sorts?.length" size="sm" :disabled="tab.executing" @click="$emit('clear-sort')">
          {{ t('清空排序') }}
        </AppButton>
      </div>
      <div v-if="!tab.sorts?.length" class="filter-section-hint">{{ t('暂无排序，可点击表头或添加排序') }}</div>
      <div v-for="(sortItem, index) in tab.sorts || []" :key="sortItem.field" class="table-sort-row">
        <span class="sort-order-index">{{ Number(index) + 1 }}</span>
        <AppSelect
          class="filter-select filter-sort-field"
          size="sm"
          :model-value="sortItem.field"
          :options="sortFields"
          @change="(v) => $emit('change-sort-field', { index, value: v })"
        />
        <div class="sort-direction-group">
          <button
            :class="{ active: sortItem.order === 'ASC' }"
            @click="$emit('change-sort-order', { field: sortItem.field, order: 'ASC' })"
          >
            {{ t('升序') }}
          </button>
          <button
            :class="{ active: sortItem.order === 'DESC' }"
            @click="$emit('change-sort-order', { field: sortItem.field, order: 'DESC' })"
          >
            {{ t('降序') }}
          </button>
        </div>
        <div class="sort-move-group">
          <button
            class="toolbar-icon-btn"
            :disabled="index === 0"
            :title="t('提高排序优先级')"
            @click="$emit('move-sort', { index, delta: -1 })"
          >
            <AppIcon name="chevron-up" />
          </button>
          <button
            class="toolbar-icon-btn"
            :disabled="index === (tab.sorts || []).length - 1"
            :title="t('降低排序优先级')"
            @click="$emit('move-sort', { index, delta: 1 })"
          >
            <AppIcon name="chevron-down" />
          </button>
        </div>
        <button class="toolbar-icon-btn" :title="t('移除该排序')" @click="$emit('remove-sort', sortItem.field)">
          <AppIcon name="close" />
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { t } from '@/i18n'
import { AppIcon, AppButton, AppSelect } from '@/components'
import FilterGroupEditor from './FilterGroupEditor.vue'

defineProps({
  tab: { type: Object as any, required: true },
  activeFilterCount: { type: Number, default: 0 },
  expressionText: { type: String, default: '' },
  fieldOptions: { type: Array as any, default: () => [] },
  connectorOptions: { type: Array as any, default: () => [] },
  operatorOptionsFor: { type: Function as any, required: true },
  filterPlaceholder: { type: Function as any, required: true },
  registerInput: { type: Function as any, required: true },
  onFieldChange: { type: Function as any, required: true },
  sortFields: { type: Array as any, default: () => [] },
  nextSortField: { type: String, default: '' }
})

defineEmits([
  'apply',
  'reset',
  'add-sort',
  'clear-sort',
  'change-sort-field',
  'change-sort-order',
  'move-sort',
  'remove-sort'
])
</script>
