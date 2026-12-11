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

  <TableFilterPanel
    v-if="tab.filterSortOpen"
    :tab="tab"
    :active-filter-count="activeFilterCount"
    :expression-text="filterExpressionText"
    :field-options="fieldOptions"
    :connector-options="connectorOptions"
    :operator-options-for="operatorOptionsFor"
    :filter-placeholder="filterPlaceholder"
    :register-input="setFilterInputRef"
    :on-field-change="onFilterFieldChange"
    :sort-fields="allFields"
    :next-sort-field="nextSortField(tab) || ''"
    @apply="applyTableFilters(tab)"
    @reset="resetTableFilters(tab)"
    @add-sort="addTableSort(tab, $event)"
    @clear-sort="clearTableSort(tab)"
    @change-sort-field="({ index, value }) => changeTableSortField(tab, index, value)"
    @change-sort-order="({ field, order }) => changeTableSortOrder(tab, field, order)"
    @move-sort="({ index, delta }) => moveTableSort(tab, index, delta)"
    @remove-sort="removeTableSort(tab, $event)"
  />

  <TableColumnPanel
    :show="showColumnPanel"
    :tab="tab"
    :all-fields="allFields"
    :visible-count="fields.length"
    :hidden-count="hiddenFieldCount"
    :column-meta="columnMeta"
    :freeze-options="freezeSelectOptions"
    :is-field-hidden="isFieldHidden"
    @show-all="showAllColumns(tab)"
    @reset-widths="resetColumnWidths(tab)"
    @toggle="toggleColumnVisibility(tab, $event)"
    @set-frozen="setFrozenColumnCount(tab, $event)"
  />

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
                    <col style="width: 56px" />
                    <col v-for="fieldName in fields" :key="fieldName" :style="columnWidthStyle(tab, fieldName)" />
                    <col v-if="canEditTable(tab)" style="width: 112px" />
                  </colgroup>
                  <thead>
                    <tr>
                      <th
                        class="row-index-col"
                        :class="{ 'is-frozen': tab.frozenCount > 0 }"
                        :style="tab.frozenCount > 0 ? { left: '0px' } : undefined"
                      >
                        #
                      </th>
                      <th
                        v-for="fieldName in fields"
                        :key="fieldName"
                        :class="[
                          'auto-width',
                          {
                            'has-sort': sortIndex(tab, fieldName) >= 0,
                            'sort-asc': sortIndex(tab, fieldName) >= 0 && sortOrder(tab, fieldName) === 'ASC',
                            'sort-desc': sortIndex(tab, fieldName) >= 0 && sortOrder(tab, fieldName) === 'DESC',
                            'is-frozen': isFrozenField(tab, fieldName),
                            'column-selected': isColumnSelected(fieldName)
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
                          :title="t('点击选中整列，点击排序图标排序')"
                          @click="onHeaderColumnClick(fieldName)"
                        >
                          <div class="th-headline">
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
                            <button
                              v-if="fieldFilterCount(fieldName)"
                              type="button"
                              class="th-filter-badge"
                              :title="t('该列已设置 {p0} 个筛选条件，点击编辑', { p0: fieldFilterCount(fieldName) })"
                              @click.stop="prepareTableFilter(tab, fieldName)"
                            >
                              <AppIcon name="filter" />
                            </button>
                            <button
                              type="button"
                              class="th-sort-btn"
                              :class="{ active: sortIndex(tab, fieldName) >= 0 }"
                              :title="t('排序')"
                              @click.stop="toggleFieldSort(tab, fieldName, $event)"
                            >
                              <AppIcon
                                :name="
                                  sortIndex(tab, fieldName) >= 0
                                    ? sortOrder(tab, fieldName) === 'ASC'
                                      ? 'sort-ascending'
                                      : 'sort-descending'
                                    : 'chevrons-up-down'
                                "
                              />
                            </button>
                            <div
                              class="th-actions"
                              :title="t('更多')"
                              @click.stop="showFieldSortMenu($event, tab, fieldName)"
                            >
                              <AppIcon name="more-vertical" />
                            </div>
                          </div>
                          <span
                            v-if="columnMeta(fieldName)?.columnType"
                            class="th-type"
                            :title="columnMeta(fieldName)?.columnType"
                          >
                            {{ columnMeta(fieldName)?.columnType }}
                          </span>
                          <span
                            v-if="columnMeta(fieldName)?.comment"
                            class="th-desc"
                            :title="columnMeta(fieldName)?.comment"
                          >
                            {{ columnMeta(fieldName)?.comment }}
                          </span>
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
                      v-memo="[rowView, isEditingRow(rowView), selectedColumn]"
                      :data-row-index="rowView.index"
                      :class="{
                        'deleted-row': rowView.deleted,
                        'updated-row': rowView.updated,
                        'selected-row': rowView.selected
                      }"
                    >
                      <td
                        class="row-index-col"
                        :class="{ 'is-frozen': tab.frozenCount > 0 }"
                        :style="tab.frozenCount > 0 ? { left: '0px' } : undefined"
                        @click="onRowNumberClick($event, rowView.row)"
                        @contextmenu.prevent.stop="onRowNumberMenu($event, rowView.row)"
                      >
                        {{ rowNumber(rowView.index) }}
                      </td>
                      <td
                        v-for="cell in rowView.cells"
                        :key="cell.field"
                        :data-row-index="rowView.index"
                        :data-field="cell.field"
                        :class="{
                          'edited-cell': cell.edited,
                          'is-frozen': cell.frozen,
                          'column-selected': isColumnSelected(cell.field)
                        }"
                        :style="cell.frozenStyle"
                        @click="clearColumnSelection"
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
                      <ResultRowActions
                        v-if="canEditTable(tab)"
                        :deleted="rowView.deleted"
                        duplicable
                        insertable
                        @restore="restoreDeletedRow(tab, rowView.row)"
                        @duplicate="duplicateRow(tab, rowView.row)"
                        @insert="copyRowAsInsert(tab, rowView.row)"
                        @delete="deleteRow(tab, rowView.row)"
                      />
                    </tr>
                    <ResultInsertRow
                      v-for="(draft, index) in tab.rowInserts"
                      :key="'insert-' + index"
                      :fields="fields"
                      :values="draft.values"
                      :engine="tabEngine"
                      :cell-meta="insertCellMeta"
                      :is-frozen="insertFrozen"
                      :column-style="insertColumnStyle"
                      :frozen-count="tab.frozenCount || 0"
                      :show-actions="canEditTable(tab)"
                      @commit="(name, value) => setNewRowValue(tab, index, name, value)"
                      @invalid="notifyInvalidCell"
                      @remove="removeNewRow(tab, index)"
                    />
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
        <EmptyState v-else size="sm" :title="t('点击刷新加载表数据')" />
      </div>
      <PendingChangesBar
        v-if="hasPendingChanges(tab)"
        :title="t('数据已修改')"
        :counts="pendingCounts"
        :busy="tab.executing"
        @preview="previewChanges(tab)"
        @discard="discardTableChanges(tab)"
        @save="saveTableChanges(tab)"
      />
      <ResultFooter
        :paginated="
          Boolean(tab.queryResult && tab.queryResult.success && tab.queryResult.totalPages && rows.length > 0)
        "
        :jump-page="tab.queryResult?.jumpPage"
        :page="tab.queryResult?.currentPage"
        :total-pages="tab.queryResult?.totalPages"
        show-page-size
        :page-size="tab.pageSize || 100"
        :page-size-options="pageSizeOptions"
        @update:jump-page="(value) => (tab.queryResult.jumpPage = value)"
        @first="firstPage(tab)"
        @prev="prevPage(tab)"
        @next="nextPage(tab)"
        @last="lastPage(tab)"
        @jump="jumpToPage(tab)"
        @page-size-change="onPageSizeChange"
      >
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
      </ResultFooter>
    </div>
  </div>

  <div
    v-if="tableRowMenu.show"
    ref="tableRowMenuRef"
    v-clamp-viewport
    class="context-menu table-row-menu"
    role="menu"
    :style="{ left: tableRowMenu.x + 'px', top: tableRowMenu.y + 'px' }"
    @click.stop
    @keydown="onTableRowMenuKeydown"
  >
    <div role="menuitem" class="menu-item" @click="copyTableSelection()">
      <AppIcon name="table" />
      {{ t('复制选区（{p0} 行 × {p1} 列）', { p0: selectedRowCount, p1: selectedColumnCount }) }}
    </div>
    <div role="menuitem" class="menu-item" @click="copyTableSelectionJson()">
      <AppIcon name="code" />
      {{ t('复制选区为 JSON') }}
    </div>
    <div role="menuitem" class="menu-item" @click="copyTableSelectionInsert()">
      <AppIcon name="code" />
      {{ t('复制选中行为 INSERT 语句') }}
    </div>
    <div class="menu-divider" role="separator" />
    <div role="menuitem" class="menu-item danger" @click="deleteTableSelection()">
      <AppIcon name="trash" />
      {{ t('删除选中行') }}
    </div>
    <div role="menuitem" class="menu-item" @click="exportTableSelection()">
      <AppIcon name="download" />
      {{ t('导出选中行') }}
    </div>
  </div>
</template>

<script setup lang="ts">
import { t } from '@/i18n'
import { AppIcon, AppInput, EmptyState, OverflowMenu } from '@/components'
import TypedCellInput from './TypedCellInput.vue'
import TableFilterPanel from './TableFilterPanel.vue'
import TableColumnPanel from './TableColumnPanel.vue'
import ResultFooter from './ResultFooter.vue'
import ResultInsertRow from './ResultInsertRow.vue'
import ResultRowActions from './ResultRowActions.vue'
import PendingChangesBar from './PendingChangesBar.vue'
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
  isColumnSelected,
  selectColumn,
  clearColumnSelection,
  selectedColumn,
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
  previewChanges,
  removeNewRow,
  restoreDeletedRow,
  saveTableChanges,
  selectTableRow,
  setNewRowValue,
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
  focusTableGridContainer,
  onTableGridFocus,
  onTableGridKeydown,
  tableRowMenuRef,
  tableRowMenu,
  selectedRowCount,
  selectedColumnCount,
  openTableRowMenu,
  onTableRowMenuKeydown,
  copyTableSelection,
  copyTableSelectionJson,
  copyTableSelectionInsert,
  deleteTableSelection,
  exportTableSelection
} = useTableTab(props)

function onHeaderColumnClick(fieldName) {
  selectColumn(fieldName)
  focusTableGridContainer()
}

function onRowNumberClick(event, row) {
  clearColumnSelection()
  focusTableGridContainer()
  selectTableRow(props.tab, row, { shift: event.shiftKey, toggle: event.ctrlKey || event.metaKey })
}

function onRowNumberMenu(event, row) {
  clearColumnSelection()
  focusTableGridContainer()
  openTableRowMenu(event, props.tab, row)
}

function insertCellMeta(fieldName) {
  return { ...columnMeta(fieldName), autoIncrement: isAutoIncrement(fieldName) }
}

function insertFrozen(fieldName) {
  return isFrozenField(props.tab, fieldName)
}

function insertColumnStyle(fieldName) {
  return frozenStyle(props.tab, fieldName)
}
</script>
