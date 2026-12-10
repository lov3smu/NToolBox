<template>
  <!-- eslint-disable vue/no-mutating-props -->
  <div class="query-toolbar table-query-toolbar">
    <button
      class="toolbar-btn"
      :class="{ active: tab.filterSortOpen || activeFilterCount > 0 }"
      :disabled="tab.executing"
      :title="t('筛选和排序')"
      @click="toggleFilterSort(tab)"
    >
      <AppIcon name="filter" class="toolbar-btn-icon" />
      <span class="toolbar-btn-text">{{ t('筛选排序') }}</span>
      <span v-if="activeFilterCount > 0" class="toolbar-badge">{{ activeFilterCount }}</span>
    </button>
    <button
      class="toolbar-btn"
      :class="{ active: showColumnPanel }"
      :disabled="tab.executing"
      :title="t('列显示、列宽与冻结')"
      @click="showColumnPanel = !showColumnPanel"
    >
      <AppIcon name="columns" class="toolbar-btn-icon" />
      <span class="toolbar-btn-text">{{ t('列') }}</span>
      <span v-if="hiddenFieldCount > 0" class="toolbar-badge">{{ hiddenFieldCount }}</span>
    </button>
    <button class="toolbar-btn" :disabled="tab.executing" :title="t('刷新')" @click="refreshTableData(tab)">
      <AppIcon name="refresh" class="toolbar-btn-icon" />
      <span class="toolbar-btn-text">{{ t('刷新') }}</span>
    </button>
    <div class="toolbar-divider" />
    <button
      class="toolbar-btn"
      :disabled="tab.executing || !canEditTable(tab)"
      :title="canEditTable(tab) ? t('新增行') : t('视图或没有主键的表不支持直接编辑')"
      @click="addRow(tab)"
    >
      <AppIcon name="plus" class="toolbar-btn-icon" />
      <span class="toolbar-btn-text">{{ t('新增行') }}</span>
    </button>
    <button
      class="toolbar-btn"
      :disabled="tab.executing || !canEditTable(tab)"
      :title="canEditTable(tab) ? t('删除选中行') : t('视图或没有主键的表不支持直接编辑')"
      @click="deleteSelectedRows(tab)"
    >
      <AppIcon name="trash" class="toolbar-btn-icon" />
      <span class="toolbar-btn-text">{{ t('删除') }}</span>
    </button>
    <div class="toolbar-divider" />
    <div class="table-toolbar-menu">
      <button
        class="toolbar-btn"
        :class="{ active: structureMenuOpen }"
        :disabled="tab.executing"
        :title="t('查看结构、设计表、ER 图')"
        aria-haspopup="menu"
        :aria-expanded="structureMenuOpen"
        @click.stop="toggleStructureMenu"
      >
        <AppIcon name="table" class="toolbar-btn-icon" />
        <span class="toolbar-btn-text">{{ t('结构') }}</span>
        <AppIcon name="chevron-down" class="toolbar-caret" />
      </button>
      <div
        v-if="structureMenuOpen"
        ref="structureMenuRef"
        v-clamp-viewport
        class="toolbar-dropdown"
        role="menu"
        @click.stop
        @keydown="onStructureMenuKeydown"
      >
        <button
          type="button"
          role="menuitem"
          class="toolbar-dropdown-item"
          @click="runStructureAction(openStructureDialog, tab)"
        >
          {{ t('查看表结构') }}
        </button>
        <button
          v-if="currentCapabilities.tableDesigner"
          type="button"
          role="menuitem"
          class="toolbar-dropdown-item"
          @click="runStructureAction(openTableDesigner, tab)"
        >
          {{ t('可视化设计表') }}
        </button>
        <button
          type="button"
          role="menuitem"
          class="toolbar-dropdown-item"
          @click="runStructureAction(openErDialog, tab)"
        >
          {{ t('数据库 ER 图') }}
        </button>
      </div>
    </div>
    <OverflowMenu :items="moreActions" @select="onMoreAction">
      <template #trigger="{ open, toggle }">
        <button
          class="toolbar-btn"
          aria-haspopup="menu"
          :aria-expanded="open"
          :disabled="tab.executing"
          :title="t('更多')"
          @click.stop="toggle"
        >
          <AppIcon name="more" class="toolbar-btn-icon" />
          <span class="toolbar-btn-text">{{ t('更多') }}</span>
          <AppIcon name="chevron-down" class="toolbar-caret" />
        </button>
      </template>
    </OverflowMenu>
    <div class="toolbar-spacer" />
    <div class="table-search-group">
      <AppInput
        v-model="tab.searchKeyword"
        type="text"
        class="table-search-input"
        size="sm"
        plain
        :placeholder="t('搜索表内数据，回车确认')"
        @keyup.enter="searchTableData(tab)"
      />
      <button class="toolbar-icon-btn" :title="t('搜索')" @click="searchTableData(tab)">
        <AppIcon name="search" />
      </button>
      <button v-if="tab.searchKeyword" class="toolbar-icon-btn" :title="t('清除搜索')" @click="clearSearch(tab)">
        <AppIcon name="close" />
      </button>
    </div>
  </div>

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
        :register-input="setFilterInputRef"
        :on-field-change="onFilterFieldChange"
      />
      <div class="table-filter-actions">
        <AppButton variant="primary" size="sm" :disabled="tab.executing" @click="applyTableFilters(tab)">
          {{ t('应用筛选') }}
        </AppButton>
        <AppButton size="sm" :disabled="tab.executing" @click="resetTableFilters(tab)">
          {{ t('重置全部') }}
        </AppButton>
        <span class="filter-action-hint">{{ t('输入后按回车可直接应用') }}</span>
        <span v-if="filterExpressionText" class="filter-expression-preview" :title="filterExpressionText">
          {{ filterExpressionText }}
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
          :disabled="!nextSortField(tab)"
          :title="nextSortField(tab) ? t('添加下一列排序') : t('所有字段均已参与排序')"
          @click="addTableSort(tab, nextSortField(tab))"
        >
          {{ t('添加排序') }}
        </AppButton>
        <AppButton v-if="tab.sorts?.length" size="sm" :disabled="tab.executing" @click="clearTableSort(tab)">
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
          :options="allFields"
          @change="(v) => changeTableSortField(tab, index, v)"
        />
        <div class="sort-direction-group">
          <button
            :class="{ active: sortItem.order === 'ASC' }"
            @click="changeTableSortOrder(tab, sortItem.field, 'ASC')"
          >
            {{ t('升序') }}
          </button>
          <button
            :class="{ active: sortItem.order === 'DESC' }"
            @click="changeTableSortOrder(tab, sortItem.field, 'DESC')"
          >
            {{ t('降序') }}
          </button>
        </div>
        <div class="sort-move-group">
          <button
            class="toolbar-icon-btn"
            :disabled="index === 0"
            :title="t('提高排序优先级')"
            @click="moveTableSort(tab, index, -1)"
          >
            <AppIcon name="chevron-up" />
          </button>
          <button
            class="toolbar-icon-btn"
            :disabled="index === (tab.sorts || []).length - 1"
            :title="t('降低排序优先级')"
            @click="moveTableSort(tab, index, 1)"
          >
            <AppIcon name="chevron-down" />
          </button>
        </div>
        <button class="toolbar-icon-btn" :title="t('移除该排序')" @click="removeTableSort(tab, sortItem.field)">
          <AppIcon name="close" />
        </button>
      </div>
    </div>
  </div>

  <div v-if="showColumnPanel" class="table-column-panel">
    <div class="filter-section-head">
      <span class="filter-section-title">{{ t('列显示') }}</span>
      <span class="filter-section-hint">{{ fields.length }} / {{ allFields.length }} {{ t('列可见') }}</span>
      <AppButton size="sm" :disabled="!hiddenFieldCount" @click="showAllColumns(tab)">
        {{ t('全部显示') }}
      </AppButton>
      <AppButton size="sm" @click="resetColumnWidths(tab)">{{ t('重置列宽') }}</AppButton>
    </div>
    <div class="column-toggle-list">
      <label v-for="fieldName in allFields" :key="fieldName" class="column-toggle-item">
        <AppCheckbox
          :model-value="!isFieldHidden(tab, fieldName)"
          :disabled="fields.length === 1 && !isFieldHidden(tab, fieldName)"
          @change="toggleColumnVisibility(tab, fieldName)"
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
          :options="freezeSelectOptions"
          @change="(v) => setFrozenColumnCount(tab, v)"
        />
      </label>
      <span class="filter-section-hint">{{ t('拖动表头右侧边缘可调整列宽，按表记忆；右键单元格可按值快速筛选') }}</span>
    </div>
  </div>

  <div class="query-body table-query-body">
    <div class="query-result-wrapper full-height">
      <div class="query-result">
        <div v-if="tab.executing" class="result-loading">
          <div class="loading-spinner" />
          <span>{{ t('正在查询...') }}</span>
        </div>
        <div v-else-if="tab.queryResult" class="query-result-content">
          <div v-if="tab.queryResult.success" class="result-body">
            <div class="result-table-wrapper">
              <div
                ref="tableScrollRef"
                class="result-table-scroll"
                tabindex="0"
                @keydown="onTableGridKeydown"
                @focus="onTableGridFocus"
              >
                <table class="result-table editable-table" :class="{ 'has-frozen-columns': tab.frozenCount > 0 }">
                  <colgroup>
                    <col style="width: 36px" />
                    <col style="width: 56px" />
                    <col v-for="fieldName in fields" :key="fieldName" :style="columnWidthStyle(tab, fieldName)" />
                    <col v-if="canEditTable(tab)" style="width: 112px" />
                  </colgroup>
                  <thead>
                    <tr>
                      <th class="row-select-col" :class="{ 'is-frozen': tab.frozenCount > 0 }">
                        <AppCheckbox
                          :model-value="isAllSelected(tab)"
                          :disabled="!canEditTable(tab)"
                          :title="t('全选当前页')"
                          @change="toggleAllRows(tab, $event.target.checked)"
                        />
                      </th>
                      <th class="row-index-col" :class="{ 'is-frozen': tab.frozenCount > 0 }">#</th>
                      <th
                        v-for="fieldName in fields"
                        :key="fieldName"
                        :class="[
                          'auto-width',
                          {
                            'has-sort': sortIndex(tab, fieldName) >= 0,
                            'sort-asc': sortIndex(tab, fieldName) >= 0 && sortOrder(tab, fieldName) === 'ASC',
                            'sort-desc': sortIndex(tab, fieldName) >= 0 && sortOrder(tab, fieldName) === 'DESC',
                            'is-frozen': isFrozenField(tab, fieldName)
                          }
                        ]"
                        :style="frozenStyle(tab, fieldName)"
                        draggable="true"
                        @dragstart="onFieldDragStart($event, tab, fieldName)"
                        @dragover.prevent="onFieldDragOver($event)"
                        @drop.prevent="onFieldDrop($event, tab, fieldName)"
                      >
                        <div
                          class="th-content"
                          :title="t('点击表头切换排序，Shift + 点击可追加多列排序')"
                          @click="toggleFieldSort(tab, fieldName, $event)"
                        >
                          <span
                            v-if="sortIndex(tab, fieldName) >= 0"
                            class="sort-rank-badge"
                            :title="t('排序优先级 {p0}', { p0: sortIndex(tab, fieldName) + 1 })"
                          >
                            {{ sortIndex(tab, fieldName) + 1 }}
                          </span>
                          <span class="th-name" :title="fieldTitle(fieldName)">
                            {{ fieldName }}
                          </span>
                          <span v-if="columnMeta(fieldName)?.columnKey === 'PRI'" class="pk-badge">PK</span>
                          <span class="th-type">{{ columnMeta(fieldName)?.columnType }}</span>
                          <button
                            v-if="fieldFilterCount(fieldName)"
                            type="button"
                            class="th-filter-badge"
                            :title="t('该列已设置 {p0} 个筛选条件，点击编辑', { p0: fieldFilterCount(fieldName) })"
                            @click.stop="prepareTableFilter(tab, fieldName)"
                          >
                            <AppIcon name="filter" />
                          </button>
                          <div
                            class="th-actions"
                            :title="t('筛选与排序')"
                            @click.stop="showFieldSortMenu($event, tab, fieldName)"
                          >
                            <AppIcon name="more-vertical" />
                          </div>
                        </div>
                        <span
                          class="col-resizer"
                          :title="t('拖动调整列宽')"
                          @mousedown.stop.prevent="startColumnResize($event, tab, fieldName)"
                          @click.stop
                        />
                      </th>
                      <th v-if="canEditTable(tab)" class="row-action-col" />
                    </tr>
                  </thead>
                  <tbody>
                    <tr
                      v-for="rowView in displayRows"
                      :key="rowView.renderKey"
                      v-memo="[rowView, isEditingRow(rowView)]"
                      :data-row-index="rowView.index"
                      :class="{
                        'deleted-row': rowView.deleted,
                        'updated-row': rowView.updated,
                        'selected-row': rowView.selected
                      }"
                    >
                      <td class="row-select-col" :class="{ 'is-frozen': tab.frozenCount > 0 }">
                        <AppCheckbox
                          :model-value="rowView.selected"
                          :disabled="!canEditTable(tab) || rowView.deleted"
                          @change="toggleRowSelection(tab, rowView.row)"
                        />
                      </td>
                      <td class="row-index-col" :class="{ 'is-frozen': tab.frozenCount > 0 }">
                        {{ rowNumber(rowView.index) }}
                      </td>
                      <td
                        v-for="cell in rowView.cells"
                        :key="cell.field"
                        :data-row-index="rowView.index"
                        :data-field="cell.field"
                        :class="{
                          'edited-cell': cell.edited,
                          'is-frozen': cell.frozen
                        }"
                        :style="cell.frozenStyle"
                        @dblclick="showCellViewer(tab, rowView.row, cell.field)"
                        @contextmenu.prevent="
                          openCellFilterMenu($event, tab, cell.field, getCellValue(tab, rowView.row, cell.field))
                        "
                      >
                        <template v-if="rowView.deleted">{{ cell.text }}</template>
                        <template v-else-if="cell.editable">
                          <TypedCellInput
                            v-if="isEditingCell(tab, rowView.row, cell.field)"
                            :ref="setCellEditorRef"
                            :kind="
                              cellEditorKind(columnMeta(cell.field)?.columnType || columnMeta(cell.field)?.dataType)
                            "
                            :engine="tabEngine"
                            :value="cellInputValue(tab, rowView.row, cell.field)"
                            @commit="updateCell(tab, rowView.row, cell.field, $event)"
                            @invalid="notifyInvalidCell"
                            @blur="endCellEdit"
                            @cancel="cancelCellEdit"
                          />
                          <span
                            v-else
                            class="cell-text"
                            :class="cell.class"
                            @click="beginCellEdit(tab, rowView.row, cell.field)"
                          >
                            {{ cell.text }}
                          </span>
                        </template>
                        <template v-else>
                          <span class="cell-text" :class="cell.class">{{ cell.text }}</span>
                        </template>
                      </td>
                      <td v-if="canEditTable(tab)" class="row-action-col">
                        <button
                          v-if="rowView.deleted"
                          class="row-action-btn"
                          :title="t('撤销删除')"
                          @click="restoreDeletedRow(tab, rowView.row)"
                        >
                          <AppIcon name="refresh" />
                        </button>
                        <template v-else>
                          <button
                            class="row-action-btn"
                            :title="t('复制为新行')"
                            @click="duplicateRow(tab, rowView.row)"
                          >
                            <AppIcon name="copy" />
                          </button>
                          <button
                            class="row-action-btn"
                            :title="t('复制为 INSERT 语句')"
                            @click="copyRowAsInsert(tab, rowView.row)"
                          >
                            <AppIcon name="code" />
                          </button>
                          <button
                            class="row-action-btn danger"
                            :title="t('删除行')"
                            @click="deleteRow(tab, rowView.row)"
                          >
                            <AppIcon name="trash" />
                          </button>
                        </template>
                      </td>
                    </tr>
                    <tr v-for="(draft, index) in tab.rowInserts" :key="'insert-' + index" class="insert-row">
                      <td class="row-select-col" :class="{ 'is-frozen': tab.frozenCount > 0 }">
                        <span class="insert-badge">+</span>
                      </td>
                      <td class="row-index-col" :class="{ 'is-frozen': tab.frozenCount > 0 }">{{ t('新') }}</td>
                      <td
                        v-for="fieldName in fields"
                        :key="fieldName"
                        :class="{ 'is-frozen': isFrozenField(tab, fieldName) }"
                        :style="frozenStyle(tab, fieldName)"
                      >
                        <TypedCellInput
                          :kind="cellEditorKind(columnMeta(fieldName)?.columnType || columnMeta(fieldName)?.dataType)"
                          :engine="tabEngine"
                          :value="formatCellInput(draft.values[fieldName])"
                          :placeholder="isAutoIncrement(fieldName) ? t('自动') : ''"
                          @commit="setNewRowValue(tab, index, fieldName, $event)"
                          @invalid="notifyInvalidCell"
                        />
                      </td>
                      <td v-if="canEditTable(tab)" class="row-action-col">
                        <button
                          class="row-action-btn danger"
                          :title="t('移除新增行')"
                          @click="removeNewRow(tab, index)"
                        >
                          <AppIcon name="close" />
                        </button>
                      </td>
                    </tr>
                    <tr v-if="rows.length === 0 && tab.rowInserts.length === 0" class="empty-row">
                      <td :colspan="colSpan">
                        {{ tab.searchKeyword || activeFilterCount ? t('没有符合条件的数据') : t('表无数据') }}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>
          <div v-else class="result-error">{{ tab.queryResult.error }}</div>
        </div>
        <div v-else class="result-empty">{{ t('点击刷新加载表数据') }}</div>
      </div>
      <div v-if="hasPendingChanges(tab)" class="pending-changes-bar">
        <div class="pending-changes-info">
          <span class="pending-changes-dot" />
          <span class="pending-changes-title">{{ t('数据已修改') }}</span>
          <span class="pending-changes-counts">
            <span v-if="pendingCounts.updated" class="pending-change-chip"
              >{{ t('更新') }} {{ pendingCounts.updated }} {{ t('行') }}</span
            >
            <span v-if="pendingCounts.deleted" class="pending-change-chip removed">
              {{ t('删除') }} {{ pendingCounts.deleted }} {{ t('行') }}
            </span>
            <span v-if="pendingCounts.inserted" class="pending-change-chip added">
              {{ t('新增') }} {{ pendingCounts.inserted }} {{ t('行') }}
            </span>
          </span>
        </div>
        <div class="pending-changes-actions">
          <AppButton size="sm" :disabled="tab.executing" @click="previewChanges(tab)">
            {{ t('预览 SQL') }}
          </AppButton>
          <AppButton size="sm" :disabled="tab.executing" @click="discardTableChanges(tab)">
            {{ t('撤销') }}
          </AppButton>
          <AppButton variant="primary" size="sm" :disabled="tab.executing" @click="saveTableChanges(tab)">
            {{ tab.executing ? t('提交中...') : t('提交修改') }}
          </AppButton>
        </div>
      </div>
      <div class="result-footer">
        <div class="footer-left">
          <span v-if="tab.queryResult && tab.queryResult.success" class="result-stats">
            {{ tab.queryResult.countApproximate ? t('约') : t('共') }}
            {{ tab.queryResult.totalRows ?? rows.length }} {{ t('行') }}
          </span>
          <span
            v-if="tab.queryResult && tab.queryResult.success && !canEditTable(tab)"
            class="readonly-badge"
            :title="t('视图或没有主键的表不支持直接编辑')"
          >
            {{ t('只读') }}
          </span>
          <ResultPagination
            v-if="tab.queryResult && tab.queryResult.success && tab.queryResult.totalPages && rows.length > 0"
            v-model:jump-page="tab.queryResult.jumpPage"
            :page="tab.queryResult.currentPage"
            :total-pages="tab.queryResult.totalPages"
            @first="firstPage(tab)"
            @prev="prevPage(tab)"
            @next="nextPage(tab)"
            @last="lastPage(tab)"
            @jump="jumpToPage(tab)"
          />
        </div>
        <div class="footer-right">
          <label class="page-size-group">
            <span class="page-size-label">{{ t('每页') }}</span>
            <AppSelect
              class="page-size-select"
              size="xs"
              :model-value="tab.pageSize || 100"
              :options="pageSizeOptions"
              @change="onPageSizeChange"
            />
          </label>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { t } from '@/i18n'
import { AppIcon, AppButton, AppInput, AppSelect, AppCheckbox, OverflowMenu } from '@/components'
import TypedCellInput from './TypedCellInput.vue'
import FilterGroupEditor from './FilterGroupEditor.vue'
import ResultPagination from './ResultPagination.vue'
import { formatCellInput } from '../cellFormat'
import { cellEditorKind } from '../cellEditing'
import { useTableTab } from '../table/useTableTab'

const props = defineProps({
  tab: { type: Object as any, required: true }
})

const {
  currentCapabilities,
  tabEngine,
  showColumnPanel,
  structureMenuOpen,
  structureMenuRef,
  moreActions,
  onMoreAction,
  toggleStructureMenu,
  onStructureMenuKeydown,
  runStructureAction,
  refreshTableData,
  toggleFilterSort,
  openStructureDialog,
  openTableDesigner,
  openErDialog,
  allFields,
  fields,
  hiddenFieldCount,
  isFieldHidden,
  columnWidthStyle,
  frozenStyle,
  isFrozenField,
  startColumnResize,
  columnMeta,
  fieldTitle,
  isAutoIncrement,
  freezeSelectOptions,
  resetColumnWidths,
  setFrozenColumnCount,
  showAllColumns,
  toggleColumnVisibility,
  addRow,
  canEditTable,
  copyRowAsInsert,
  deleteRow,
  deleteSelectedRows,
  discardTableChanges,
  duplicateRow,
  getCellValue,
  hasPendingChanges,
  isAllSelected,
  previewChanges,
  removeNewRow,
  restoreDeletedRow,
  saveTableChanges,
  setNewRowValue,
  toggleAllRows,
  toggleRowSelection,
  updateCell,
  pendingCounts,
  isEditingRow,
  isEditingCell,
  setCellEditorRef,
  beginCellEdit,
  endCellEdit,
  cancelCellEdit,
  cellInputValue,
  notifyInvalidCell,
  showCellViewer,
  addTableSort,
  applyTableFilters,
  changeTableSortField,
  changeTableSortOrder,
  clearTableSort,
  connectorOptions,
  fieldOptions,
  activeFilterCount,
  filterExpressionText,
  fieldFilterCount,
  setFilterInputRef,
  sortIndex,
  sortOrder,
  nextSortField,
  filterPlaceholder,
  operatorOptionsFor,
  onFilterFieldChange,
  onFieldDragOver,
  onFieldDragStart,
  onFieldDrop,
  openCellFilterMenu,
  prepareTableFilter,
  removeTableSort,
  resetTableFilters,
  showFieldSortMenu,
  toggleFieldSort,
  moveTableSort,
  pageSizeOptions,
  rows,
  colSpan,
  displayRows,
  rowNumber,
  onPageSizeChange,
  clearSearch,
  firstPage,
  prevPage,
  nextPage,
  lastPage,
  jumpToPage,
  searchTableData,
  tableScrollRef,
  onTableGridFocus,
  onTableGridKeydown
} = useTableTab(props)
</script>
