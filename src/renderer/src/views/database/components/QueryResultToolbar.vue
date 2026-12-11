<template>
  <div class="result-header">
    <div v-if="tab.queryResults && tab.queryResults.length > 1" class="result-tabs">
      <div
        v-for="result in tab.queryResults"
        :key="result.index"
        :class="['result-tab', { active: tab.activeResultIndex === result.index }]"
        @click="$emit('switch-result', result.index)"
      >
        {{ result.name }}
      </div>
    </div>
    <span v-else class="result-title">{{ t('查询结果') }}</span>
    <div class="result-header-actions">
      <span v-if="tab.queryResult.editLoading" class="result-edit-hint">{{ t('正在识别可编辑性…') }}</span>
      <span
        v-else-if="tab.queryResult.editSource"
        class="result-edit-badge"
        :title="
          t('来源表 {p0}.{p1}', {
            p0: tab.queryResult.editSource.database,
            p1: tab.queryResult.editSource.tableName
          })
        "
      >
        {{ t('可编辑') }}<template v-if="tab.queryResult.editSource.isUniqueKey"> {{ t('· 唯一键') }}</template>
      </span>
      <span
        v-else-if="tab.queryResult.editChecked && tab.queryResult.readonlyReason"
        class="result-readonly-badge"
        :title="tab.queryResult.readonlyReason"
      >
        {{ t('只读') }}
      </span>
      <AppButton
        v-if="tab.previousResult && tab.queryResult.success"
        class="result-compare-btn"
        size="xs"
        :title="t('与上一次执行结果对比')"
        @click="$emit('open-compare')"
      >
        {{ t('对比上次') }}
      </AppButton>
      <template v-if="canEdit && tab.queryResult.editMode">
        <AppButton size="sm" :disabled="tab.queryResult.saving" @click="$emit('add-row')">
          {{ t('新增行') }}
        </AppButton>
        <AppButton size="sm" :disabled="tab.queryResult.saving" @click="$emit('delete-selected')">
          {{ t('删除选中') }}
        </AppButton>
      </template>
      <AppButton v-if="canEdit" size="sm" :disabled="tab.queryResult.saving" @click="$emit('toggle-edit-mode')">
        {{ tab.queryResult.editMode ? t('退出编辑') : t('编辑结果') }}
      </AppButton>
      <div
        v-if="
          tab.queryResult.success &&
          tab.queryResult.rows &&
          tab.queryResult.rows.length > 0 &&
          !tab.queryResult.editMode
        "
        class="result-view-switch"
      >
        <AppButton size="xs" :variant="resultView === 'table' ? 'primary' : 'secondary'" @click="$emit('show-table')">
          {{ t('表格') }}
        </AppButton>
        <AppButton size="xs" :variant="resultView === 'chart' ? 'primary' : 'secondary'" @click="$emit('show-chart')">
          {{ t('图表') }}
        </AppButton>
      </div>
      <div
        v-if="tab.queryResult.success && tab.queryResult.rows && tab.queryResult.rows.length > 0"
        class="result-search"
      >
        <AppIcon name="search" class="result-search-icon" />
        <AppInput
          v-model="search"
          class="result-search-input"
          size="sm"
          plain
          :placeholder="t('搜索结果')"
          @keyup.enter="$emit('jump', $event.shiftKey ? -1 : 1)"
        />
        <button
          v-if="searchTerm"
          class="result-search-btn result-search-filter"
          :class="{ active: searchFilterActive }"
          :title="t('仅显示包含关键词的行')"
          :aria-pressed="searchFilterActive"
          @click="$emit('toggle-filter')"
        >
          <AppIcon name="filter" />
        </button>
        <span
          v-if="searchTerm"
          class="result-search-count"
          :title="searchMatches?.truncated ? t('匹配数过多，仅显示前 {p0} 处结果', { p0: SEARCH_MATCH_LIMIT }) : ''"
        >
          {{ searchMatchLabel }}
        </span>
        <button v-if="search.trim()" class="result-search-btn" :title="t('上一个匹配')" @click="$emit('jump', -1)">
          <AppIcon name="arrow-up" />
        </button>
        <button v-if="search.trim()" class="result-search-btn" :title="t('下一个匹配')" @click="$emit('jump', 1)">
          <AppIcon name="arrow-down" />
        </button>
      </div>
      <AppButton
        v-if="hiddenColumnCount"
        class="result-show-columns"
        size="xs"
        :title="t('恢复被隐藏的列')"
        @click="$emit('show-all-columns')"
      >
        <AppIcon name="eye" />
        {{ t('显示隐藏列（{p0}）', { p0: hiddenColumnCount }) }}
      </AppButton>
      <div v-if="visibleFieldCount > 1" class="result-freeze">
        <AppIcon name="columns" class="result-freeze-icon" />
        <AppSelect
          :model-value="frozenCount"
          class="result-freeze-select"
          size="xs"
          :title="t('冻结列')"
          :options="frozenOptions"
          @change="(v) => $emit('set-frozen', v)"
        />
      </div>
      <span class="result-info">
        {{ tab.queryResult.success ? t('成功 - 耗时: {p0}ms', { p0: tab.queryResult.duration }) : t('失败') }}
      </span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { t } from '@/i18n'
import { AppIcon, AppButton, AppInput, AppSelect } from '@/components'
import { SEARCH_MATCH_LIMIT } from '../resultGrid'

defineProps({
  tab: { type: Object as any, required: true },
  canEdit: { type: Boolean, default: false },
  resultView: { type: String, default: 'table' },
  searchTerm: { type: String, default: '' },
  searchFilterActive: { type: Boolean, default: false },
  searchMatches: { type: Object as any, default: null },
  searchMatchLabel: { type: String, default: '' },
  hiddenColumnCount: { type: Number, default: 0 },
  visibleFieldCount: { type: Number, default: 0 },
  frozenCount: { type: Number, default: 0 },
  frozenOptions: { type: Array as any, default: () => [] }
})

const search = defineModel<string>('search', { type: String, default: '' })

defineEmits([
  'switch-result',
  'open-compare',
  'add-row',
  'delete-selected',
  'toggle-edit-mode',
  'show-table',
  'show-chart',
  'jump',
  'toggle-filter',
  'show-all-columns',
  'set-frozen'
])
</script>
