<template>
  <!-- eslint-disable vue/no-mutating-props -->
  <div class="filter-tree-nodes" :class="{ 'is-root': depth === 0 }">
    <div v-for="(node, index) in nodes" :key="index" class="filter-tree-node">
      <div v-if="isFilterGroup(node)" class="filter-group-box">
        <div class="filter-group-head">
          <AppSelect
            v-if="Number(index) > 0"
            v-model="node.connector"
            class="filter-select filter-connector"
            size="xs"
            :options="connectorOptions"
            :title="t('与上一条件的组合方式')"
          />
          <button
            type="button"
            class="filter-group-toggle"
            :title="node.collapsed ? t('展开分组') : t('折叠分组')"
            :aria-expanded="!node.collapsed"
            @click="node.collapsed = !node.collapsed"
          >
            <AppIcon :name="node.collapsed ? 'chevron-right' : 'chevron-down'" />
          </button>
          <span class="filter-group-title">{{ t('分组') }}</span>
          <span class="filter-group-summary">{{ t('{p0} 个条件', { p0: groupConditionCount(node) }) }}</span>
          <button
            class="toolbar-icon-btn filter-remove-btn"
            :title="t('移除分组')"
            @click="removeTableFilter(tab, nodes, Number(index))"
          >
            <AppIcon name="close" />
          </button>
        </div>
        <div v-show="!node.collapsed" class="filter-group-body">
          <FilterGroupEditor
            :tab="tab"
            :nodes="node.children"
            :depth="depth + 1"
            :field-options="fieldOptions"
            :connector-options="connectorOptions"
            :operator-options-for="operatorOptionsFor"
            :placeholder-for="placeholderFor"
            :register-input="registerInput"
            :on-field-change="onFieldChange"
            :max-depth="maxDepth"
          />
        </div>
      </div>
      <div v-else class="table-filter-row">
        <span v-if="Number(index) === 0" class="filter-prefix">{{ t('当') }}</span>
        <AppSelect
          v-else
          v-model="node.connector"
          class="filter-select filter-connector"
          size="xs"
          :options="connectorOptions"
          :title="t('与上一条件的组合方式')"
        />
        <AppSelect
          v-model="node.field"
          class="filter-select filter-field"
          size="sm"
          :options="fieldOptions"
          @change="onFieldChange(tab, node)"
        />
        <AppSelect
          v-model="node.operator"
          class="filter-select filter-operator"
          size="sm"
          :options="operatorOptionsFor(node.field)"
        />
        <AppInput
          v-if="!['IS NULL', 'IS NOT NULL'].includes(node.operator)"
          :ref="(el) => registerInput(node, el)"
          v-model="node.value"
          type="text"
          class="filter-value"
          size="sm"
          plain
          :placeholder="placeholderFor(node.operator)"
          @keyup.enter="applyTableFilters(tab)"
        />
        <button
          class="toolbar-icon-btn filter-remove-btn"
          :title="t('移除条件')"
          @click="removeTableFilter(tab, nodes, Number(index))"
        >
          <AppIcon name="close" />
        </button>
      </div>
    </div>
    <div v-if="depth > 0 && !nodes.length" class="filter-group-empty">{{ t('空分组不参与筛选') }}</div>
    <div class="filter-tree-foot">
      <button type="button" class="filter-add-link" @click="addTableFilter(tab, nodes)">
        <AppIcon name="plus" />
        {{ t('添加条件') }}
      </button>
      <button
        type="button"
        class="filter-add-link"
        :disabled="depth >= maxDepth"
        :title="depth >= maxDepth ? t('分组嵌套层级已达上限') : t('添加子分组')"
        @click="addTableFilterGroup(tab, nodes)"
      >
        <AppIcon name="plus" />
        {{ depth === 0 ? t('添加分组') : t('添加子分组') }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { inject } from 'vue'
import { t } from '@/i18n'
import { AppIcon, AppInput, AppSelect } from '@/components'
import { countFilterConditions, FILTER_GROUP_MAX_DEPTH, isFilterGroup } from '../filterTree'

defineOptions({ name: 'FilterGroupEditor' })

defineProps({
  tab: { type: Object as any, required: true },
  nodes: { type: Array as any, required: true },
  depth: { type: Number, default: 0 },
  fieldOptions: { type: Array as any, default: () => [] },
  connectorOptions: { type: Array as any, default: () => [] },
  operatorOptionsFor: { type: Function as any, required: true },
  placeholderFor: { type: Function as any, required: true },
  registerInput: { type: Function as any, required: true },
  onFieldChange: { type: Function as any, required: true },
  maxDepth: { type: Number, default: FILTER_GROUP_MAX_DEPTH }
})

const databaseStore: any = inject('database')
const { addTableFilter, addTableFilterGroup, applyTableFilters, removeTableFilter } = databaseStore

function groupConditionCount(node) {
  return countFilterConditions(node.children)
}
</script>
