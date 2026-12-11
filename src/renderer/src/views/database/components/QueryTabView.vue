<template>
  <!-- eslint-disable vue/no-mutating-props -->
  <div class="query-toolbar">
    <div class="toolbar-left">
      <div class="toolbar-select-group">
        <AppIcon name="layers" class="toolbar-icon" />
        <AppSelect
          v-model="tab.connectionName"
          class="toolbar-select"
          size="sm"
          :options="connectionOptions"
          @change="onTabConnectionChange(tab)"
        />
      </div>
      <div class="toolbar-select-group">
        <AppIcon name="database" class="toolbar-icon" />
        <AppSelect
          v-model="tab.database"
          class="toolbar-select"
          size="sm"
          :options="databaseOptions"
          @change="onTabDatabaseChange(tab)"
        />
      </div>
      <AppButton
        variant="primary"
        size="sm"
        :disabled="!tab.sqlQuery || tab.executing"
        :title="t('运行')"
        @click="executeQueryForTab(tab)"
      >
        <AppIcon name="run" />
        {{ t('运行') }}
      </AppButton>
      <AppButton
        variant="warning"
        size="sm"
        :disabled="!tab.executing"
        :title="t('停止')"
        @click="stopQueryForTab(tab)"
      >
        <AppIcon name="stop" />
        {{ t('停止') }}
      </AppButton>
      <div class="toolbar-divider" />
      <template v-if="tab.inTransaction">
        <span class="transaction-badge">{{ t('事务中') }}</span>
        <AppButton variant="primary" size="sm" :title="t('提交事务')" @click="commitTransactionForTab(tab)">
          {{ t('提交') }}
        </AppButton>
        <AppButton variant="warning" size="sm" :title="t('回滚事务')" @click="rollbackTransactionForTab(tab)">
          {{ t('回滚') }}
        </AppButton>
      </template>
      <button v-else class="toolbar-icon-btn" :title="t('开始事务')" @click="beginTransactionForTab(tab)">
        <AppIcon name="refresh" />
      </button>
    </div>
    <div class="toolbar-right">
      <button class="toolbar-icon-btn" :title="t('查询历史')" @click="openHistoryDialog('history')">
        <AppIcon name="history" />
      </button>
      <button class="toolbar-icon-btn" :title="t('SQL 片段')" @click="openHistoryDialog('snippets')">
        <AppIcon name="bookmark" />
      </button>
      <button
        class="toolbar-icon-btn"
        :disabled="!tab.sqlQuery"
        :title="t('存为片段')"
        @click="saveSnippetFromTab(tab)"
      >
        <AppIcon name="file-plus" />
      </button>
      <button class="toolbar-icon-btn" :title="t('AI 生成 SQL')" @click="openAiDialog(tab)">
        <AppIcon name="sparkles" />
      </button>
      <button class="toolbar-icon-btn" :title="t('AI 处理选中 SQL')" @click="openInlineAiForTab(tab)">
        <AppIcon name="bot" />
      </button>
      <button
        class="toolbar-icon-btn"
        :disabled="!tab.sqlQuery"
        :title="t('执行计划')"
        @click="explainQueryForTab(tab)"
      >
        <AppIcon name="network" />
      </button>
      <button
        class="toolbar-icon-btn"
        :disabled="!tab.queryResult"
        :title="t('复制结果为 CSV')"
        @click="copyResultCsv(tab)"
      >
        <AppIcon name="copy" />
      </button>
      <button
        class="toolbar-icon-btn"
        :disabled="!tab.queryResult"
        :title="t('发送到…')"
        :aria-label="t('发送到…')"
        @click="openSendMenuForResult($event, tab)"
      >
        <AppIcon name="shuffle" />
      </button>
      <button
        class="toolbar-icon-btn"
        :disabled="!tab.queryResult"
        :title="t('导出查询结果')"
        @click="openExportDialog(tab)"
      >
        <AppIcon name="download" />
      </button>
      <div class="toolbar-divider" />
      <button class="toolbar-icon-btn" :disabled="!tab.sqlQuery" :title="t('美化 SQL')" @click="formatSqlForTab(tab)">
        <AppIcon name="align-justify" />
      </button>
      <button
        class="toolbar-icon-btn"
        :disabled="!tab.sqlQuery"
        :title="t('压缩 SQL')"
        :aria-label="t('压缩 SQL')"
        @click="compressSqlForTab(tab)"
      >
        <AppIcon name="fold-vertical" />
      </button>
      <button class="toolbar-icon-btn" :title="t('清空')" @click="clearQueryForTab(tab)">
        <AppIcon name="trash" />
      </button>
    </div>
  </div>
  <div class="query-body" :class="{ 'has-result': tab.queryResult }">
    <div class="query-editor-wrapper" :style="{ flex: tab.queryResult ? `0 0 ${editorRatio(tab)}%` : '1' }">
      <SqlEditor
        :ref="
          (el) => {
            if (el) tab.editorRef = el
          }
        "
        v-model="tab.sqlQuery"
        :tables="getTabTables(tab)"
        :databases="getTabDatabases(tab)"
        :schema="getTabSchema(tab)"
        :snippets="querySnippets"
        :placeholder="getTabPlaceholder(tab)"
        :connection-name="tab.connectionName"
        :database="tab.database"
        :settings="databaseEditor"
        @execute="executeEditorStatement(tab, $event)"
      />
    </div>

    <div
      v-if="tab.queryResult"
      :class="['query-splitter', { active: resizingTabId === tab.id }]"
      :title="t('拖动调整编辑器与结果区域高度')"
      @pointerdown="startQueryResize($event, tab)"
    />

    <div v-if="tab.queryResult" class="query-result-wrapper">
      <div class="query-result">
        <QueryResultToolbar
          v-model:search="resultSearch"
          :tab="tab"
          :can-edit="canEditResult(tab.queryResult)"
          :result-view="resultViewOf(tab)"
          :search-term="searchTerm"
          :search-filter-active="searchFilterActive"
          :search-matches="searchMatches"
          :search-match-label="searchMatchLabel"
          :hidden-column-count="hiddenColumns.size"
          :visible-field-count="visibleFields.length"
          :frozen-count="frozenCount"
          :frozen-options="frozenOptions"
          @switch-result="switchResultTab(tab, $event)"
          @open-compare="openResultCompare(tab)"
          @add-row="addResultRow(tab.queryResult)"
          @delete-selected="deleteRowsInSelection()"
          @toggle-edit-mode="toggleResultEditMode(tab.queryResult)"
          @show-table="tab.resultView = 'table'"
          @show-chart="showChartView(tab)"
          @jump="jumpToMatch($event)"
          @toggle-filter="toggleSearchFilter"
          @show-all-columns="showAllColumns"
          @set-frozen="setFrozenCount"
        />
        <div v-if="tab.queryResult.success" class="query-result-content">
          <div
            v-if="tab.queryResult.rows && tab.queryResult.rows.length > 0 && resultViewOf(tab) === 'chart'"
            class="result-chart-wrapper"
          >
            <QueryChart :fields="tab.queryResult.fields" :rows="tab.queryResult.rows" />
          </div>
          <div v-else-if="tab.queryResult.rows && tab.queryResult.rows.length > 0" class="result-table-wrapper">
            <div ref="tableScrollRef" class="result-table-scroll" tabindex="0" @keydown="onResultGridKeydown">
              <table
                :class="[
                  'result-table',
                  { 'editable-table': tab.queryResult.editMode, 'has-frozen-columns': frozenCount > 0 }
                ]"
              >
                <thead>
                  <tr>
                    <th
                      class="row-index-col"
                      :class="{ 'is-frozen': frozenCount > 0 }"
                      :style="frozenCount > 0 ? { left: rowIndexLeftStyle } : undefined"
                    >
                      #
                    </th>
                    <th
                      v-for="field in visibleFields"
                      :key="field.name"
                      :class="[
                        'auto-width',
                        'sortable-th',
                        sortClasses(field.name),
                        { 'is-frozen': isFrozenField(field.name), 'column-selected': isColumnSelected(field.name) }
                      ]"
                      :style="columnStyle(field.name)"
                      :title="t('点击选中整列，点击排序图标排序')"
                      @click="selectResultColumn(field.name)"
                    >
                      <div class="th-content">
                        <div class="th-headline">
                          <span class="th-name" :title="field.name">{{ field.name }}</span>
                          <span v-if="tab.queryResult.editSource?.primaryKeys?.includes(field.name)" class="pk-badge">
                            PK
                          </span>
                          <span v-if="sortOrder(field.name)" class="sort-order">{{ sortOrder(field.name) }}</span>
                          <button
                            type="button"
                            class="th-sort-btn"
                            :class="{ active: sortOrder(field.name) > 0 }"
                            :title="t('排序')"
                            @click.stop="toggleResultSort(field.name, $event)"
                          >
                            <AppIcon :name="sortIconName(field.name)" />
                          </button>
                          <button
                            type="button"
                            class="th-actions"
                            :title="t('更多')"
                            @click.stop="openResultHeaderMenu($event, field.name)"
                          >
                            <AppIcon name="more-vertical" />
                          </button>
                        </div>
                        <span v-if="resultFieldType(field)" class="th-type" :title="resultFieldType(field)">
                          {{ resultFieldType(field) }}
                        </span>
                        <span v-if="resultFieldDesc(field)" class="th-desc" :title="resultFieldDesc(field)">
                          {{ resultFieldDesc(field) }}
                        </span>
                      </div>
                      <span class="th-resizer" @click.stop @pointerdown.stop="startColumnResize($event, field.name)" />
                    </th>
                    <th v-if="tab.queryResult.editMode" class="row-action-col" />
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="(row, index) in renderedRows"
                    :key="index"
                    :data-row-index="index"
                    :class="{
                      'deleted-row': isResultRowDeleted(tab.queryResult, row),
                      'updated-row': isResultRowUpdated(tab.queryResult, row),
                      'row-selected': isRowFullySelected(index)
                    }"
                  >
                    <td
                      class="row-index-col"
                      :class="{ 'is-frozen': frozenCount > 0 }"
                      :style="frozenCount > 0 ? { left: rowIndexLeftStyle } : undefined"
                      @click="onResultRowNumberClick(index, $event)"
                      @contextmenu.prevent.stop="openResultRowMenu($event, index)"
                    >
                      {{ rowNumberOf(row) }}
                    </td>
                    <td
                      v-for="field in visibleFields"
                      :key="field.name"
                      :data-row-index="index"
                      :data-field="field.name"
                      :style="columnStyle(field.name)"
                      :class="{
                        'edited-cell': isResultCellEdited(tab.queryResult, row, field.name),
                        'cell-selected': isCellSelected(index, field.name),
                        'search-hit': isSearchHit(row, field.name),
                        'search-hit-active': isSearchActive(row, field.name),
                        'is-frozen': isFrozenField(field.name)
                      }"
                      :data-search-active="isSearchActive(row, field.name) || undefined"
                      @click="onResultCellClick(index, field.name, $event)"
                      @contextmenu.prevent.stop="openResultCellMenu($event, 'row', index, field.name)"
                      @dblclick="onResultCellDblclick(tab, row, field.name)"
                    >
                      <template v-if="tab.queryResult.editMode && isResultRowDeleted(tab.queryResult, row)">
                        {{ formatCellValue(row[field.name]) }}
                      </template>
                      <template
                        v-else-if="tab.queryResult.editMode && isEditableResultField(tab.queryResult, field.name)"
                      >
                        <TypedCellInput
                          :kind="cellEditorKind(resultColumnMeta(tab.queryResult, field.name)?.columnType)"
                          :engine="tabEngine"
                          :value="resultCellInputValue(tab.queryResult, row, field.name)"
                          :disabled="tab.queryResult.saving"
                          @commit="updateResultCell(tab.queryResult, row, field.name, $event)"
                          @invalid="notifyInvalidCell"
                        />
                      </template>
                      <template v-else>{{
                        formatCellValue(getResultCellValue(tab.queryResult, row, field.name))
                      }}</template>
                    </td>
                    <ResultRowActions
                      v-if="tab.queryResult.editMode"
                      :deleted="isResultRowDeleted(tab.queryResult, row)"
                      @restore="restoreResultDeletedRow(tab.queryResult, row)"
                      @delete="deleteResultRow(tab.queryResult, row)"
                    />
                  </tr>
                  <ResultInsertRow
                    v-for="(draft, index) in tab.queryResult.rowInserts"
                    v-show="tab.queryResult.editMode"
                    :key="'insert-' + index"
                    :fields="visibleFields.map((field) => field.name)"
                    :values="draft.values"
                    :engine="tabEngine"
                    :cell-meta="(name) => resultColumnMeta(tab.queryResult, name)"
                    :is-frozen="isFrozenField"
                    :column-style="columnStyle"
                    :frozen-count="frozenCount"
                    :index-style="frozenCount > 0 ? { left: rowIndexLeftStyle } : undefined"
                    :disabled="tab.queryResult.saving"
                    @commit="(name, value) => setResultNewRowValue(tab.queryResult, index, name, value)"
                    @invalid="notifyInvalidCell"
                    @remove="removeResultNewRow(tab.queryResult, index)"
                    @cell-menu="(event, name) => openResultCellMenu(event, 'insert', index, name)"
                  />
                </tbody>
              </table>
            </div>
            <div v-if="displayRows.length > renderedRows.length" class="result-render-more">
              <AppButton size="sm" @click="renderMore">
                {{ t('显示更多（已显示 {p0}/{p1} 行）', { p0: renderedRows.length, p1: displayRows.length }) }}
              </AppButton>
            </div>
          </div>
          <div v-else class="result-empty">{{ tab.queryResult.rowCount }} {{ t('行受影响') }}</div>
        </div>
        <div v-else class="result-error">
          <span class="result-error-message">{{ tab.queryResult.error }}</span>
          <AppButton
            v-if="tab.queryResult.errorLocation"
            size="xs"
            :title="t('在编辑器中定位错误位置')"
            @click="revealErrorLocation(tab)"
          >
            <AppIcon name="corner-up-left" />
            {{
              t('定位到第 {p0} 行第 {p1} 列', {
                p0: tab.queryResult.errorLocation.line,
                p1: tab.queryResult.errorLocation.column
              })
            }}
          </AppButton>
        </div>
      </div>
      <PendingChangesBar
        v-if="tab.queryResult.editMode && hasResultPendingChanges(tab.queryResult)"
        :title="t('结果已修改')"
        :counts="pendingResultCounts(tab.queryResult)"
        :busy="tab.queryResult.saving"
        @preview="previewResultChanges(tab.queryResult)"
        @discard="discardResultChanges(tab.queryResult)"
        @save="saveResultChanges(tab, tab.queryResult)"
      />
      <ResultFooter
        :paginated="
          Boolean(
            tab.queryResult.success &&
            tab.queryResult.isSelect &&
            tab.queryResult.rows &&
            tab.queryResult.rows.length > 0
          )
        "
        :jump-page="tab.queryResult.jumpPage"
        :page="tab.queryResult.currentPage"
        :total-pages="tab.queryResult.totalPages"
        @update:jump-page="(value) => (tab.queryResult.jumpPage = value)"
        @first="firstPage(tab)"
        @prev="prevPage(tab)"
        @next="nextPage(tab)"
        @last="lastPage(tab)"
        @jump="jumpToPage(tab)"
      >
        <span v-if="tab.queryResult.success && tab.queryResult.rows" class="result-stats">
          {{ tab.queryResult.totalRows || tab.queryResult.rows.length }} {{ t('行') }}
        </span>
        <span
          v-if="tab.queryResult.truncated"
          class="result-truncated"
          :title="
            t('结果超过 {p0} 行上限，仅显示前 {p1} 行，可在 SQL 中追加 LIMIT 缩小范围', {
              p0: DATABASE_RESULT_ROW_LIMIT,
              p1: tab.queryResult.rows.length
            })
          "
        >
          {{ t('已截断') }}
        </span>
        <span v-if="selectionStats && selectionStats.cells > 1" class="result-selection-stats">
          {{ t('已选 {p0} 行 × {p1} 列', { p0: selectionStats.rowCount, p1: selectionStats.columnCount }) }}
          <template v-if="selectionStats.numericCount">
            · {{ t('数值 {p0} 个', { p0: selectionStats.numericCount }) }} ·
            {{ t('求和 {p0}', { p0: formatStatNumber(selectionStats.sum) }) }} ·
            {{ t('均值 {p0}', { p0: formatStatNumber(selectionStats.average) }) }}
          </template>
        </span>
        <template #right>
          <div v-if="limitSettingsDialog.show && limitSettingsDialog.tabId === tab.id" class="footer-settings-panel">
            <label class="settings-checkbox">
              <AppCheckbox v-model="autoLimit" />
              <span>{{ t('限制记录') }}</span>
            </label>
            <div v-if="autoLimit" class="settings-limit-input">
              <AppInput v-model.number="limitCount" type="number" class="limit-input" plain min="1" max="100000" />
              <span class="limit-label">{{ t('条记录（每页）') }}</span>
            </div>
          </div>
          <div
            :class="[
              'footer-settings',
              {
                active: limitSettingsDialog.show && limitSettingsDialog.tabId === tab.id
              }
            ]"
            :title="t('设置')"
            @click="toggleLimitSettingsDialog(tab)"
          >
            <AppIcon name="settings" />
          </div>
        </template>
      </ResultFooter>
    </div>
  </div>

  <SendToMenu
    :visible="sendMenu.show"
    :x="sendMenu.x"
    :y="sendMenu.y"
    :resource="sendResource"
    @close="sendMenu.show = false"
    @sent="onSendDone"
  />

  <InlineAiDialog
    :visible="inlineAiVisible"
    :text="inlineAiText"
    context="code"
    :apply-label="t('替换选中 SQL')"
    @apply="applyInlineAi"
    @close="inlineAiVisible = false"
  />

  <div
    v-if="resultCellMenu.show"
    ref="resultCellMenuRef"
    v-clamp-viewport
    class="context-menu result-cell-menu"
    role="menu"
    :style="{ left: resultCellMenu.x + 'px', top: resultCellMenu.y + 'px' }"
    @click.stop
    @keydown="onResultMenuKeydown"
  >
    <template v-if="resultCellMenu.kind === 'insert'">
      <div role="menuitem" class="menu-item" @click="applyMenuSetNull()">
        <AppIcon name="not-equal" />
        {{ t('设为 NULL') }}
      </div>
    </template>
    <template v-else-if="resultCellMenu.kind === 'rows'">
      <div role="menuitem" class="menu-item" @click="copyMenuSelection()">
        <AppIcon name="table" />
        {{ t('复制选区（{p0} 行 × {p1} 列）', { p0: selectionRowCount, p1: selectionColumnCount }) }}
      </div>
      <div role="menuitem" class="menu-item" @click="copyMenuSelectionJson()">
        <AppIcon name="code" />
        {{ t('复制选区为 JSON') }}
      </div>
      <div v-if="menuRowsInsertVisible" role="menuitem" class="menu-item" @click="copyMenuRowsInsert()">
        <AppIcon name="code" />
        {{ t('复制选中行为 INSERT 语句') }}
      </div>
      <div class="menu-divider" role="separator" />
      <div v-if="isMenuRowsDeletable" role="menuitem" class="menu-item danger" @click="deleteMenuRows()">
        <AppIcon name="trash" />
        {{ t('删除选中行') }}
      </div>
      <div role="menuitem" class="menu-item" @click="exportFromRowMenu()">
        <AppIcon name="download" />
        {{ t('导出查询结果') }}
      </div>
    </template>
    <template v-else>
      <div role="menuitem" class="menu-item" @click="copyMenuCell()">
        <AppIcon name="copy" />
        {{ t('复制单元格') }}
      </div>
      <div v-if="selectionCellCount > 1" role="menuitem" class="menu-item" @click="copyMenuSelection()">
        <AppIcon name="table" />
        {{ t('复制选区（{p0} 行 × {p1} 列）', { p0: selectionRowCount, p1: selectionColumnCount }) }}
      </div>
      <div role="menuitem" class="menu-item" @click="copyMenuRow()">
        <AppIcon name="columns" />
        {{ t('复制整行') }}
      </div>
      <div role="menuitem" class="menu-item" @click="copyMenuRowJson()">
        <AppIcon name="code" />
        {{ t('复制整行为 JSON') }}
      </div>
      <div v-if="selectionCellCount > 1" role="menuitem" class="menu-item" @click="copyMenuSelectionJson()">
        <AppIcon name="code" />
        {{ t('复制选区为 JSON') }}
      </div>
      <div v-if="selectionCellCount > 1" role="menuitem" class="menu-item" @click="copyMenuSelectionMarkdown()">
        <AppIcon name="table" />
        {{ t('复制选区为 Markdown 表格') }}
      </div>
      <div v-if="menuInsertSql" role="menuitem" class="menu-item" @click="copyMenuInsertSql()">
        <AppIcon name="code" />
        {{ t('复制为 INSERT') }}
      </div>
      <template v-if="isMenuCellEditable">
        <div role="menuitem" class="menu-item" @click="applyMenuSetNull()">
          <AppIcon name="not-equal" />
          {{ t('设为 NULL') }}
        </div>
        <div v-if="isMenuCellEdited" role="menuitem" class="menu-item" @click="applyMenuClearEdit()">
          <AppIcon name="rotate-ccw" />
          {{ t('恢复原值') }}
        </div>
      </template>
    </template>
  </div>

  <div
    v-if="resultHeaderMenu.show"
    ref="resultHeaderMenuRef"
    v-clamp-viewport
    class="context-menu result-header-menu"
    role="menu"
    :style="{ left: resultHeaderMenu.x + 'px', top: resultHeaderMenu.y + 'px' }"
    @click.stop
    @keydown="onResultHeaderMenuKeydown"
  >
    <div class="menu-title">
      <span class="menu-title-field">{{ resultHeaderMenu.fieldName }}</span>
    </div>
    <div role="menuitem" class="menu-item" @click="headerMenuSort('asc')">
      <AppIcon name="sort-ascending" />
      {{ t('升序排序') }}
    </div>
    <div role="menuitem" class="menu-item" @click="headerMenuSort('desc')">
      <AppIcon name="sort-descending" />
      {{ t('降序排序') }}
    </div>
    <div v-if="sortOrder(resultHeaderMenu.fieldName)" role="menuitem" class="menu-item" @click="headerMenuClearSort()">
      <AppIcon name="close" />
      {{ t('清除此列排序') }}
    </div>
    <div class="menu-divider" role="separator" />
    <div role="menuitem" class="menu-item" @click="headerMenuHideColumn()">
      <AppIcon name="eye-off" />
      {{ t('隐藏此列') }}
    </div>
  </div>
</template>

<script setup lang="ts">
import { inject } from 'vue'
import { t } from '@/i18n'
import SqlEditor from './SqlEditor/SqlEditor.vue'
import QueryChart from './QueryChart/QueryChart.vue'
import { SendToMenu, InlineAiDialog, AppIcon, AppButton, AppInput, AppSelect, AppCheckbox } from '@/components'
import QueryResultToolbar from './QueryResultToolbar.vue'
import ResultFooter from './ResultFooter.vue'
import ResultInsertRow from './ResultInsertRow.vue'
import ResultRowActions from './ResultRowActions.vue'
import PendingChangesBar from './PendingChangesBar.vue'
import TypedCellInput from './TypedCellInput.vue'
import { cellEditorKind } from '../cellEditing'
import { formatStatNumber } from '../resultGrid'
import { fieldTypeLabel } from '../query/resultFieldTypes'
import { DATABASE_RESULT_ROW_LIMIT } from '@shared/databaseClient'
import { useQueryTabResults } from '../query/useQueryTabResults'

const props = defineProps({
  tab: { type: Object as any, required: true }
})

const databaseEditor = inject('databaseEditor', null)

const {
  connectionOptions,
  databaseOptions,
  tabEngine,
  resizingTabId,
  startQueryResize,
  editorRatio,
  inlineAiVisible,
  inlineAiText,
  openInlineAiForTab,
  applyInlineAi,
  executeEditorStatement,
  notifyInvalidCell,
  resultViewOf,
  showChartView,
  revealErrorLocation,
  sendMenu,
  sendResource,
  openSendMenuForResult,
  onSendDone,
  copyResultCsv,
  isEditableResultField,
  resultCellInputValue,
  resultColumnMeta,
  formatCellValue,
  getResultCellValue,
  onTabConnectionChange,
  onTabDatabaseChange,
  executeQueryForTab,
  stopQueryForTab,
  beginTransactionForTab,
  commitTransactionForTab,
  rollbackTransactionForTab,
  switchResultTab,
  openResultCompare,
  getTabTables,
  getTabDatabases,
  getTabSchema,
  getTabPlaceholder,
  querySnippets,
  openHistoryDialog,
  saveSnippetFromTab,
  openAiDialog,
  explainQueryForTab,
  openExportDialog,
  formatSqlForTab,
  compressSqlForTab,
  clearQueryForTab,
  addResultRow,
  canEditResult,
  deleteResultRow,
  discardResultChanges,
  hasResultPendingChanges,
  isResultCellEdited,
  isResultRowDeleted,
  isResultRowUpdated,
  pendingResultCounts,
  previewResultChanges,
  removeResultNewRow,
  restoreResultDeletedRow,
  saveResultChanges,
  setResultNewRowValue,
  toggleResultEditMode,
  updateResultCell,
  onResultCellDblclick,
  resultSearch,
  searchTerm,
  searchFilterActive,
  searchMatchLabel,
  searchMatches,
  visibleFields,
  displayRows,
  renderedRows,
  hiddenColumns,
  selectionBounds,
  isRowFullySelected,
  selectionRowCount,
  selectionColumnCount,
  selectionCellCount,
  selectionStats,
  tableScrollRef,
  toggleSearchFilter,
  renderMore,
  sortOrder,
  sortClasses,
  sortIconName,
  toggleResultSort,
  selectResultColumn,
  isColumnSelected,
  isSearchHit,
  isSearchActive,
  jumpToMatch,
  rowNumberOf,
  isCellSelected,
  onResultCellClick,
  onResultRowNumberClick,
  onResultGridKeydown,
  firstPage,
  prevPage,
  nextPage,
  lastPage,
  jumpToPage,
  limitSettingsDialog,
  autoLimit,
  limitCount,
  toggleLimitSettingsDialog,
  frozenCount,
  frozenOptions,
  rowIndexLeftStyle,
  isFrozenField,
  columnStyle,
  setFrozenCount,
  startColumnResize,
  showAllColumns,
  resultCellMenuRef,
  resultCellMenu,
  openResultCellMenu,
  openResultRowMenu,
  onResultMenuKeydown,
  copyMenuCell,
  copyMenuSelection,
  copyMenuRow,
  copyMenuRowJson,
  copyMenuSelectionJson,
  copyMenuSelectionMarkdown,
  menuInsertSql,
  copyMenuInsertSql,
  menuRowsInsertVisible,
  copyMenuRowsInsert,
  isMenuRowsDeletable,
  deleteMenuRows,
  exportFromRowMenu,
  isMenuCellEditable,
  isMenuCellEdited,
  applyMenuSetNull,
  applyMenuClearEdit,
  resultHeaderMenuRef,
  resultHeaderMenu,
  openResultHeaderMenu,
  onResultHeaderMenuKeydown,
  headerMenuSort,
  headerMenuClearSort,
  headerMenuHideColumn
} = useQueryTabResults(props)

function resultFieldType(field) {
  const meta = resultColumnMeta(props.tab.queryResult, field.name)
  if (meta?.columnType) return meta.columnType
  return fieldTypeLabel(field, tabEngine.value)
}

function resultFieldDesc(field) {
  return resultColumnMeta(props.tab.queryResult, field.name)?.comment || ''
}

// 删除选中行：与行号点选/右键菜单一致，以当前选区覆盖的行为准
function deleteRowsInSelection() {
  const bounds = selectionBounds.value
  const result = props.tab.queryResult
  if (!bounds || !result?.editMode) return
  for (let rowIndex = bounds.minRow; rowIndex <= bounds.maxRow; rowIndex += 1) {
    const row = displayRows.value[rowIndex]
    if (row && !isResultRowDeleted(result, row)) deleteResultRow(result, row)
  }
}
</script>
