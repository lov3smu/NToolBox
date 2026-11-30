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
        <div class="result-header">
          <div v-if="tab.queryResults && tab.queryResults.length > 1" class="result-tabs">
            <div
              v-for="result in tab.queryResults"
              :key="result.index"
              :class="['result-tab', { active: tab.activeResultIndex === result.index }]"
              @click="switchResultTab(tab, result.index)"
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
              @click="openResultCompare(tab)"
            >
              {{ t('对比上次') }}
            </AppButton>
            <template v-if="canEditResult(tab.queryResult) && tab.queryResult.editMode">
              <AppButton size="sm" :disabled="tab.queryResult.saving" @click="addResultRow(tab.queryResult)">
                {{ t('新增行') }}
              </AppButton>
              <AppButton
                size="sm"
                :disabled="tab.queryResult.saving"
                @click="deleteSelectedResultRows(tab.queryResult)"
              >
                {{ t('删除选中') }}
              </AppButton>
            </template>
            <AppButton
              v-if="canEditResult(tab.queryResult)"
              size="sm"
              :disabled="tab.queryResult.saving"
              @click="toggleResultEditMode(tab.queryResult)"
            >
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
              <AppButton
                size="xs"
                :variant="resultViewOf(tab) === 'table' ? 'primary' : 'secondary'"
                @click="tab.resultView = 'table'"
              >
                {{ t('表格') }}
              </AppButton>
              <AppButton
                size="xs"
                :variant="resultViewOf(tab) === 'chart' ? 'primary' : 'secondary'"
                @click="showChartView(tab)"
              >
                {{ t('图表') }}
              </AppButton>
            </div>
            <div
              v-if="tab.queryResult.success && tab.queryResult.rows && tab.queryResult.rows.length > 0"
              class="result-search"
            >
              <AppIcon name="search" class="result-search-icon" />
              <AppInput
                v-model="resultSearch"
                class="result-search-input"
                size="sm"
                plain
                :placeholder="t('搜索结果')"
                @keyup.enter="jumpToMatch($event.shiftKey ? -1 : 1)"
              />
              <span v-if="resultSearch.trim()" class="result-search-count">{{ searchMatchLabel }}</span>
              <button
                v-if="resultSearch.trim()"
                class="result-search-btn"
                :title="t('上一个匹配')"
                @click="jumpToMatch(-1)"
              >
                <AppIcon name="arrow-up" />
              </button>
              <button
                v-if="resultSearch.trim()"
                class="result-search-btn"
                :title="t('下一个匹配')"
                @click="jumpToMatch(1)"
              >
                <AppIcon name="arrow-down" />
              </button>
            </div>
            <AppButton
              v-if="hiddenColumns.size"
              class="result-show-columns"
              size="xs"
              :title="t('恢复被隐藏的列')"
              @click="showAllColumns"
            >
              <AppIcon name="eye" />
              {{ t('显示隐藏列（{p0}）', { p0: hiddenColumns.size }) }}
            </AppButton>
            <span class="result-info">
              {{ tab.queryResult.success ? t('成功 - 耗时: {p0}ms', { p0: tab.queryResult.duration }) : t('失败') }}
            </span>
          </div>
        </div>
        <div v-if="tab.queryResult.success" class="query-result-content">
          <div
            v-if="tab.queryResult.rows && tab.queryResult.rows.length > 0 && resultViewOf(tab) === 'chart'"
            class="result-chart-wrapper"
          >
            <QueryChart :fields="tab.queryResult.fields" :rows="tab.queryResult.rows" />
          </div>
          <div v-else-if="tab.queryResult.rows && tab.queryResult.rows.length > 0" class="result-table-wrapper">
            <div ref="tableScrollRef" class="result-table-scroll" tabindex="0" @keydown="onResultGridKeydown">
              <table :class="['result-table', { 'editable-table': tab.queryResult.editMode }]">
                <thead>
                  <tr>
                    <th v-if="tab.queryResult.editMode" class="row-select-col">
                      <AppCheckbox
                        :model-value="isAllResultRowsSelected(tab.queryResult)"
                        :disabled="tab.queryResult.saving"
                        :title="t('全选当前页')"
                        @change="toggleAllResultRows(tab.queryResult, $event.target.checked)"
                      />
                    </th>
                    <th
                      v-for="field in visibleFields"
                      :key="field.name"
                      :class="['auto-width', 'sortable-th', sortClasses(field.name)]"
                      :style="columnStyle(field.name)"
                      :title="t('点击排序，再次点击切换方向，Shift 点击可多列排序')"
                      @click="toggleResultSort(field.name, $event)"
                    >
                      <span class="th-content">
                        <span class="th-name">{{ field.name }}</span>
                        <span v-if="sortOrder(field.name)" class="sort-order">{{ sortOrder(field.name) }}</span>
                        <span v-if="tab.queryResult.editSource?.primaryKeys?.includes(field.name)" class="pk-badge">
                          PK
                        </span>
                        <span class="th-actions" :title="t('隐藏此列')" @click.stop="hideColumn(field.name)">
                          <AppIcon name="eye-off" />
                        </span>
                      </span>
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
                      'selected-row': isResultRowSelected(tab.queryResult, row)
                    }"
                  >
                    <td v-if="tab.queryResult.editMode" class="row-select-col">
                      <AppCheckbox
                        :model-value="isResultRowSelected(tab.queryResult, row)"
                        :disabled="isResultRowDeleted(tab.queryResult, row) || tab.queryResult.saving"
                        @change="toggleResultRowSelection(tab.queryResult, row)"
                      />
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
                        'search-hit': isSearchHit(index, field.name),
                        'search-hit-active': isSearchActive(index, field.name)
                      }"
                      :data-search-active="isSearchActive(index, field.name) || undefined"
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
                    <td v-if="tab.queryResult.editMode" class="row-action-col">
                      <button
                        v-if="isResultRowDeleted(tab.queryResult, row)"
                        class="row-action-btn"
                        :title="t('撤销删除')"
                        @click="restoreResultDeletedRow(tab.queryResult, row)"
                      >
                        <AppIcon name="refresh" />
                      </button>
                      <button
                        v-else
                        class="row-action-btn danger"
                        :title="t('删除行')"
                        @click="deleteResultRow(tab.queryResult, row)"
                      >
                        <AppIcon name="trash" />
                      </button>
                    </td>
                  </tr>
                  <tr
                    v-for="(draft, index) in tab.queryResult.rowInserts"
                    v-show="tab.queryResult.editMode"
                    :key="'insert-' + index"
                    class="insert-row"
                  >
                    <td class="row-select-col"><span class="insert-badge">+</span></td>
                    <td
                      v-for="field in visibleFields"
                      :key="field.name"
                      @contextmenu.prevent.stop="openResultCellMenu($event, 'insert', index, field.name)"
                    >
                      <TypedCellInput
                        :kind="cellEditorKind(resultColumnMeta(tab.queryResult, field.name)?.columnType)"
                        :engine="tabEngine"
                        :value="formatCellInput(draft.values[field.name])"
                        :placeholder="resultColumnMeta(tab.queryResult, field.name)?.autoIncrement ? t('自动') : ''"
                        :disabled="tab.queryResult.saving"
                        @commit="setResultNewRowValue(tab.queryResult, index, field.name, $event)"
                        @invalid="notifyInvalidCell"
                      />
                    </td>
                    <td class="row-action-col">
                      <button
                        class="row-action-btn danger"
                        :title="t('移除新增行')"
                        @click="removeResultNewRow(tab.queryResult, index)"
                      >
                        <AppIcon name="close" />
                      </button>
                    </td>
                  </tr>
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
      <div v-if="tab.queryResult.editMode && hasResultPendingChanges(tab.queryResult)" class="pending-changes-bar">
        <div class="pending-changes-info">
          <span class="pending-changes-dot" />
          <span class="pending-changes-title">{{ t('结果已修改') }}</span>
          <span class="pending-changes-counts">
            <span v-if="pendingResultCounts(tab.queryResult).updated" class="pending-change-chip">
              {{ t('更新') }} {{ pendingResultCounts(tab.queryResult).updated }} {{ t('行') }}
            </span>
            <span v-if="pendingResultCounts(tab.queryResult).deleted" class="pending-change-chip removed">
              {{ t('删除') }} {{ pendingResultCounts(tab.queryResult).deleted }} {{ t('行') }}
            </span>
            <span v-if="pendingResultCounts(tab.queryResult).inserted" class="pending-change-chip added">
              {{ t('新增') }} {{ pendingResultCounts(tab.queryResult).inserted }} {{ t('行') }}
            </span>
          </span>
        </div>
        <div class="pending-changes-actions">
          <AppButton size="sm" :disabled="tab.queryResult.saving" @click="previewResultChanges(tab.queryResult)">
            {{ t('预览 SQL') }}
          </AppButton>
          <AppButton size="sm" :disabled="tab.queryResult.saving" @click="discardResultChanges(tab.queryResult)">
            {{ t('撤销') }}
          </AppButton>
          <AppButton
            variant="primary"
            size="sm"
            :disabled="tab.queryResult.saving"
            @click="saveResultChanges(tab, tab.queryResult)"
          >
            {{ tab.queryResult.saving ? t('提交中...') : t('提交修改') }}
          </AppButton>
        </div>
      </div>
      <div class="result-footer">
        <div class="footer-left">
          <span v-if="tab.queryResult.success && tab.queryResult.rows" class="result-stats">
            {{ tab.queryResult.totalRows || tab.queryResult.rows.length }} {{ t('行') }}
          </span>
          <div
            v-if="
              tab.queryResult.success &&
              tab.queryResult.isSelect &&
              tab.queryResult.rows &&
              tab.queryResult.rows.length > 0
            "
            class="footer-pagination"
          >
            <button
              class="pagination-btn"
              :disabled="!tab.queryResult.currentPage || tab.queryResult.currentPage <= 1"
              :title="t('首页')"
              @click="firstPage(tab)"
            >
              <AppIcon name="chevrons-left" />
            </button>
            <button
              class="pagination-btn"
              :disabled="!tab.queryResult.currentPage || tab.queryResult.currentPage <= 1"
              :title="t('上一页')"
              @click="prevPage(tab)"
            >
              <AppIcon name="chevron-left" />
            </button>
            <AppInput
              v-model.number="tab.queryResult.jumpPage"
              type="number"
              class="pagination-input"
              plain
              min="1"
              :max="tab.queryResult.totalPages || 1"
              :title="t('输入页码回车跳转')"
              @keyup.enter="jumpToPage(tab)"
            />
            <span class="pagination-separator">/</span>
            <span class="pagination-total">{{ tab.queryResult.totalPages || 1 }}</span>
            <button
              class="pagination-btn"
              :disabled="
                !tab.queryResult.currentPage || tab.queryResult.currentPage >= (tab.queryResult.totalPages || 1)
              "
              :title="t('下一页')"
              @click="nextPage(tab)"
            >
              <AppIcon name="chevron-right" />
            </button>
            <button
              class="pagination-btn"
              :disabled="
                !tab.queryResult.currentPage || tab.queryResult.currentPage >= (tab.queryResult.totalPages || 1)
              "
              :title="t('末页')"
              @click="lastPage(tab)"
            >
              <AppIcon name="chevrons-right" />
            </button>
          </div>
        </div>
        <div class="footer-right">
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
        </div>
      </div>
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
</template>

<script setup>
import { t } from '@/i18n'
import SqlEditor from '@/components/SqlEditor.vue'
import QueryChart from '@/components/QueryChart.vue'
import SendToMenu from '@/components/SendToMenu.vue'
import InlineAiDialog from '@/components/InlineAiDialog.vue'
import TypedCellInput from './TypedCellInput.vue'
import { copyToClipboard } from '@/utils/clipboard'
import { computed, inject, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { focusFirstMenuItem, handleMenuKeydown } from '@/utils/menuKeyboard'
import { formatCellInput, formatCellViewerText, isBinaryColumn } from '../cellFormat'
import { cellEditorKind } from '../cellEditing'
import { escapeSqlValue, quoteIdentifier } from '../rowEditing'
import { buildRowsText } from '@shared/sendTo'

import AppIcon from '@/components/AppIcon.vue'
import AppButton from '@/components/AppButton.vue'
import AppInput from '@/components/AppInput.vue'
import AppSelect from '@/components/AppSelect.vue'
import AppCheckbox from '@/components/AppCheckbox.vue'
const databaseStore = inject('database')
const databaseEditor = inject('databaseEditor', null)
const {
  addResultRow,
  autoLimit,
  beginTransactionForTab,
  canEditResult,
  clearQueryForTab,
  clearResultCellEdit,
  commitTransactionForTab,
  connections,
  deleteResultRow,
  deleteSelectedResultRows,
  discardResultChanges,
  executeQueryForTab,
  explainQueryForTab,
  firstPage,
  formatCellValue,
  formatSqlForTab,
  getResultCellValue,
  getResultPendingCounts,
  getTabDatabases,
  getTabPlaceholder,
  getTabSchema,
  getTabTables,
  hasResultPendingChanges,
  isAllResultRowsSelected,
  isResultCellEdited,
  isResultRowDeleted,
  isResultRowSelected,
  isResultRowUpdated,
  jumpToPage,
  lastPage,
  limitCount,
  limitSettingsDialog,
  loadTabSchema,
  nextPage,
  onTabConnectionChange,
  onTabDatabaseChange,
  openAiDialog,
  openCellViewer,
  openExportDialog,
  openResultCompare,
  openHistoryDialog,
  prevPage,
  previewResultChanges,
  removeResultNewRow,
  resultColumnMeta,
  restoreResultDeletedRow,
  rollbackTransactionForTab,
  saveResultChanges,
  saveSnippetFromTab,
  setResultCellNull,
  setResultNewRowNull,
  setResultNewRowValue,
  showMessage,
  stopQueryForTab,
  switchResultTab,
  toggleAllResultRows,
  toggleLimitSettingsDialog,
  toggleResultEditMode,
  toggleResultRowSelection,
  updateResultCell
} = databaseStore

const props = defineProps({
  tab: { type: Object, required: true }
})

const connectionOptions = computed(() => [
  { value: '', label: '' },
  ...(connections.value || []).map((conn) => conn.name)
])

const databaseOptions = computed(() => [{ value: '', label: '' }, ...(getTabDatabases(props.tab) || [])])

watch(
  () => [props.tab.connectionName, props.tab.database],
  ([connectionName, database]) => {
    if (connectionName && database) loadTabSchema(props.tab)
  },
  { immediate: true }
)

const resizingTabId = ref(null)
const inlineAiVisible = ref(false)
const inlineAiText = ref('')
const inlineAiEditor = ref(null)

const tabEngine = computed(
  () => connections.value?.find((conn) => conn.name === props.tab.connectionName)?.engine || 'mysql'
)

function notifyInvalidCell(message) {
  showMessage(message, 'warning')
}

function openInlineAiForTab(tab) {
  const selected = tab.editorRef?.getSelection?.() || ''
  if (!selected.trim()) {
    showMessage(t('请先在编辑器中选择要处理的 SQL'), 'warning')
    return
  }
  inlineAiText.value = selected
  inlineAiEditor.value = tab.editorRef
  inlineAiVisible.value = true
}

function applyInlineAi(result) {
  inlineAiEditor.value?.replaceSelection?.(result)
  showMessage(t('已替换选中 SQL'), 'success')
}

function executeEditorStatement(tab, sql) {
  if (tab.executing) return
  executeQueryForTab(tab, sql)
}

function escapeCsvCell(value) {
  if (value === null || value === undefined) return ''
  const text = String(value)
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

const sendMenu = ref({ show: false, x: 0, y: 0 })
const sendResource = ref(null)

async function openSendMenuForResult(event, tab) {
  const result = tab.queryResult
  const text = buildRowsText(result?.fields || [], result?.rows || [])
  if (!text) {
    await showMessage(t('当前结果没有可发送的数据'), 'warning')
    return
  }
  sendResource.value = { kind: 'text', title: t('查询结果'), text }
  const rect = event.currentTarget.getBoundingClientRect()
  sendMenu.value = { show: true, x: rect.right - 252, y: rect.bottom + 6 }
}

async function onSendDone(target) {
  await showMessage(t('已发送到 {name}', { name: t(target.name) }), 'success')
}

function isEditableResultField(result, fieldName) {
  const meta = resultColumnMeta(result, fieldName)
  if (!meta) return false
  if (/GENERATED/i.test(String(meta.extra || ''))) return false
  return !isBinaryColumn(meta.dataType || meta.columnType)
}

function resultCellInputValue(result, row, fieldName) {
  return formatCellInput(getResultCellValue(result, row, fieldName))
}

function pendingResultCounts(result) {
  return getResultPendingCounts(result)
}

function onResultCellDblclick(tab, row, fieldName) {
  const result = tab.queryResult
  if (result.editMode && !isResultRowDeleted(result, row) && isEditableResultField(result, fieldName)) return
  const meta = resultColumnMeta(result, fieldName)
  openCellViewer(fieldName, meta?.columnType || '', getResultCellValue(result, row, fieldName))
}

async function copyResultCsv(tab) {
  const result = tab.queryResult
  const rows = result?.rows || []
  const fields = (result?.fields || []).map((field) => field.name)
  if (!rows.length || !fields.length) {
    await showMessage(t('当前结果没有可复制的数据'), 'warning')
    return
  }
  const lines = [fields.map(escapeCsvCell).join(',')]
  for (const row of rows) {
    lines.push(fields.map((field) => escapeCsvCell(row[field])).join(','))
  }
  const copied = await copyToClipboard(lines.join('\n'))
  await showMessage(copied ? t('已复制 {p0} 行 CSV', { p0: rows.length }) : t('复制失败'), copied ? 'success' : 'error')
}

function resultViewOf(tab) {
  if (tab.queryResult?.editMode) return 'table'
  return tab.resultView === 'chart' ? 'chart' : 'table'
}

function showChartView(tab) {
  tab.resultView = 'chart'
  if ((tab.editorRatio ?? 50) > 40) tab.editorRatio = 40
}

function editorRatio(tab) {
  return tab.editorRatio ?? 50
}

function startQueryResize(event, tab) {
  if (event.button !== 0) return
  const body = event.currentTarget.parentElement
  const editor = event.currentTarget.previousElementSibling
  if (!body || !editor) return

  const bodyHeight = body.getBoundingClientRect().height
  if (!bodyHeight) return

  const startY = event.clientY
  const startHeight = editor.getBoundingClientRect().height
  resizingTabId.value = tab.id

  const onMove = (moveEvent) => {
    const next = ((startHeight + moveEvent.clientY - startY) / bodyHeight) * 100
    tab.editorRatio = Math.min(80, Math.max(20, next))
  }

  const onUp = () => {
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onUp)
    document.body.classList.remove('db-resizing-query')
    resizingTabId.value = null
  }

  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', onUp)
  document.body.classList.add('db-resizing-query')
  event.preventDefault()
}

const sortState = ref([])
const resultSearch = ref('')
const hiddenColumns = ref(new Set())
const activeMatchIndex = ref(0)
const selection = ref(null)
const renderLimit = ref(500)
const tableScrollRef = ref(null)
const resultCellMenuRef = ref(null)
const resultCellMenu = ref({ show: false, x: 0, y: 0, kind: 'row', row: null, rowIndex: -1, field: '' })

const visibleFields = computed(() => {
  const fields = props.tab.queryResult?.fields || []
  if (!hiddenColumns.value.size) return fields
  return fields.filter((field) => !hiddenColumns.value.has(field.name))
})

const displayRows = computed(() => {
  const rows = props.tab.queryResult?.rows || []
  const sorts = sortState.value
  if (!sorts.length) return rows
  return [...rows].sort((left, right) => {
    for (const sort of sorts) {
      const result = compareCellValues(left[sort.field], right[sort.field])
      if (result !== 0) return sort.direction === 'desc' ? -result : result
    }
    return 0
  })
})

const renderedRows = computed(() => displayRows.value.slice(0, renderLimit.value))

function renderMore() {
  renderLimit.value += 500
}

function compareCellValues(left, right) {
  const leftEmpty = left === null || left === undefined || left === ''
  const rightEmpty = right === null || right === undefined || right === ''
  if (leftEmpty || rightEmpty) return leftEmpty === rightEmpty ? 0 : leftEmpty ? 1 : -1
  const leftText = String(left).trim()
  const rightText = String(right).trim()
  const leftNumber = Number(leftText)
  const rightNumber = Number(rightText)
  if (leftText !== '' && rightText !== '' && !Number.isNaN(leftNumber) && !Number.isNaN(rightNumber)) {
    return leftNumber - rightNumber
  }
  return leftText.localeCompare(rightText, undefined, { numeric: true, sensitivity: 'base' })
}

function sortOrder(fieldName) {
  const index = sortState.value.findIndex((item) => item.field === fieldName)
  return index >= 0 ? index + 1 : 0
}

function sortClasses(fieldName) {
  const sort = sortState.value.find((item) => item.field === fieldName)
  if (!sort) return ''
  return ['has-sort', sort.direction === 'desc' ? 'sort-desc' : 'sort-asc']
}

function toggleResultSort(fieldName, event) {
  const index = sortState.value.findIndex((item) => item.field === fieldName)
  const current = index >= 0 ? sortState.value[index] : null
  if (event?.shiftKey) {
    if (!current) {
      sortState.value = [...sortState.value, { field: fieldName, direction: 'asc' }]
    } else if (current.direction === 'asc') {
      sortState.value = sortState.value.map((item) =>
        item.field === fieldName ? { ...item, direction: 'desc' } : item
      )
    } else {
      sortState.value = sortState.value.filter((item) => item.field !== fieldName)
    }
  } else if (!current) {
    sortState.value = [{ field: fieldName, direction: 'asc' }]
  } else if (current.direction === 'asc') {
    sortState.value = [{ field: fieldName, direction: 'desc' }]
  } else {
    sortState.value = []
  }
  selection.value = null
}

const RESULT_COLUMN_WIDTH_KEY = 'ntoolbox-db-result-column-widths'

function loadColumnWidths() {
  try {
    const all = JSON.parse(localStorage.getItem(RESULT_COLUMN_WIDTH_KEY) || '{}')
    return all?.[`${props.tab.connectionName || ''}|${props.tab.database || ''}`] || {}
  } catch {
    return {}
  }
}

const columnWidths = ref(loadColumnWidths())

function saveColumnWidths() {
  try {
    const all = JSON.parse(localStorage.getItem(RESULT_COLUMN_WIDTH_KEY) || '{}')
    all[`${props.tab.connectionName || ''}|${props.tab.database || ''}`] = columnWidths.value
    localStorage.setItem(RESULT_COLUMN_WIDTH_KEY, JSON.stringify(all))
  } catch {
    // 本地存储不可用时忽略列宽记忆
  }
}

function columnStyle(fieldName) {
  const width = Number(columnWidths.value[fieldName])
  return width > 0 ? { width: `${width}px` } : undefined
}

function startColumnResize(event, fieldName) {
  if (event.button !== 0) return
  const th = event.currentTarget.closest('th')
  const startX = event.clientX
  const startWidth = th?.offsetWidth || 120
  const onMove = (moveEvent) => {
    const width = Math.min(720, Math.max(60, Math.round(startWidth + moveEvent.clientX - startX)))
    columnWidths.value = { ...columnWidths.value, [fieldName]: width }
  }
  const onUp = () => {
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onUp)
    document.body.classList.remove('db-resizing-query')
    saveColumnWidths()
  }
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', onUp)
  document.body.classList.add('db-resizing-query')
}

function hideColumn(fieldName) {
  if (visibleFields.value.length <= 1) return
  hiddenColumns.value.add(fieldName)
  selection.value = null
}

function showAllColumns() {
  hiddenColumns.value.clear()
}

const searchTerm = computed(() => resultSearch.value.trim().toLowerCase())

const searchHits = computed(() => {
  const term = searchTerm.value
  const result = props.tab.queryResult
  if (!term || !result) return []
  const hits = []
  displayRows.value.slice(0, renderLimit.value).forEach((row, rowIndex) => {
    for (const field of visibleFields.value) {
      const text = formatCellValue(getResultCellValue(result, row, field.name))
      if (text && text.toLowerCase().includes(term)) hits.push(`${rowIndex}:${field.name}`)
    }
  })
  return hits
})

const searchHitSet = computed(() => new Set(searchHits.value))
const activeHitKey = computed(() => searchHits.value[activeMatchIndex.value] || '')
const searchMatchLabel = computed(() => {
  if (!searchHits.value.length) return '0/0'
  return `${Math.min(activeMatchIndex.value, searchHits.value.length - 1) + 1}/${searchHits.value.length}`
})

function isSearchHit(rowIndex, fieldName) {
  return searchHitSet.value.has(`${rowIndex}:${fieldName}`)
}

function isSearchActive(rowIndex, fieldName) {
  return Boolean(activeHitKey.value) && activeHitKey.value === `${rowIndex}:${fieldName}`
}

async function jumpToMatch(step) {
  const hits = searchHits.value
  if (!hits.length) return
  activeMatchIndex.value = (((activeMatchIndex.value + step) % hits.length) + hits.length) % hits.length
  await nextTick()
  tableScrollRef.value?.querySelector('[data-search-active="true"]')?.scrollIntoView({
    block: 'nearest',
    inline: 'nearest'
  })
}

watch(searchTerm, () => {
  activeMatchIndex.value = 0
})

const selectionBounds = computed(() => {
  const current = selection.value
  if (!current) return null
  return {
    minRow: Math.min(current.anchorRow, current.focusRow),
    maxRow: Math.max(current.anchorRow, current.focusRow),
    minColumn: Math.min(current.anchorColumn, current.focusColumn),
    maxColumn: Math.max(current.anchorColumn, current.focusColumn)
  }
})

const selectionRowCount = computed(() => {
  const bounds = selectionBounds.value
  return bounds ? bounds.maxRow - bounds.minRow + 1 : 0
})

const selectionColumnCount = computed(() => {
  const bounds = selectionBounds.value
  return bounds ? bounds.maxColumn - bounds.minColumn + 1 : 0
})

const selectionCellCount = computed(() => selectionRowCount.value * selectionColumnCount.value)

function isCellSelected(rowIndex, fieldName) {
  const bounds = selectionBounds.value
  if (!bounds) return false
  const columnIndex = visibleFields.value.findIndex((field) => field.name === fieldName)
  if (columnIndex < 0) return false
  return (
    rowIndex >= bounds.minRow &&
    rowIndex <= bounds.maxRow &&
    columnIndex >= bounds.minColumn &&
    columnIndex <= bounds.maxColumn
  )
}

function onResultCellClick(rowIndex, fieldName, event) {
  if (event.target.closest?.('input, button, select, textarea, a')) return
  tableScrollRef.value?.focus({ preventScroll: true })
  const columnIndex = visibleFields.value.findIndex((field) => field.name === fieldName)
  if (columnIndex < 0) return
  const current = selection.value
  if (event.shiftKey && current) {
    selection.value = { ...current, focusRow: rowIndex, focusColumn: columnIndex }
    return
  }
  selection.value = { anchorRow: rowIndex, anchorColumn: columnIndex, focusRow: rowIndex, focusColumn: columnIndex }
}

const GRID_PAGE_ROWS = 20

function focusGridCell(rowIndex, columnIndex, extend = false) {
  const rowCount = renderedRows.value.length
  const columnCount = visibleFields.value.length
  if (!rowCount || !columnCount) return
  const nextRow = Math.min(Math.max(rowIndex, 0), rowCount - 1)
  const nextColumn = Math.min(Math.max(columnIndex, 0), columnCount - 1)
  const current = selection.value
  if (extend && current) {
    selection.value = { ...current, focusRow: nextRow, focusColumn: nextColumn }
  } else {
    selection.value = {
      anchorRow: nextRow,
      anchorColumn: nextColumn,
      focusRow: nextRow,
      focusColumn: nextColumn
    }
  }
  nextTick(() => {
    const rowEl = tableScrollRef.value?.querySelector(`tbody tr[data-row-index="${nextRow}"]`)
    rowEl?.querySelectorAll('td[data-field]')[nextColumn]?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  })
}

async function copyGridSelection() {
  const bounds = selectionBounds.value
  const result = props.tab.queryResult
  if (!bounds || !result) return
  const fields = visibleFields.value.slice(bounds.minColumn, bounds.maxColumn + 1)
  const lines = []
  for (let rowIndex = bounds.minRow; rowIndex <= bounds.maxRow; rowIndex += 1) {
    const row = displayRows.value[rowIndex]
    if (!row) continue
    lines.push(fields.map((field) => clipboardTextOf(getResultCellValue(result, row, field.name))).join('\t'))
  }
  await copyWithToast(
    lines.join('\n'),
    t('已复制 {p0} 行 {p1} 列', { p0: bounds.maxRow - bounds.minRow + 1, p1: fields.length })
  )
}

function onResultGridKeydown(event) {
  if (!renderedRows.value.length || !visibleFields.value.length) return
  const target = event.target
  if (target.closest?.('input, textarea, select, button, a, [contenteditable="true"]')) return
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'c') {
    if (!selection.value) return
    event.preventDefault()
    copyGridSelection()
    return
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') {
    event.preventDefault()
    selection.value = {
      anchorRow: 0,
      anchorColumn: 0,
      focusRow: renderedRows.value.length - 1,
      focusColumn: visibleFields.value.length - 1
    }
    return
  }
  const current = selection.value || { anchorRow: 0, anchorColumn: 0, focusRow: 0, focusColumn: 0 }
  let handled = true
  switch (event.key) {
    case 'Enter': {
      const row = displayRows.value[current.focusRow]
      const field = visibleFields.value[current.focusColumn]
      const result = props.tab.queryResult
      if (!row || !field || !result) {
        handled = false
        break
      }
      if (result.editMode && isEditableResultField(result, field.name) && !isResultRowDeleted(result, row)) {
        const cell = tableScrollRef.value
          ?.querySelector(`tbody tr[data-row-index="${current.focusRow}"]`)
          ?.querySelectorAll('td[data-field]')[current.focusColumn]
        cell?.querySelector('input, select, textarea')?.focus()
      } else {
        onResultCellDblclick(props.tab, row, field.name)
      }
      break
    }
    case 'ArrowUp':
      focusGridCell(current.focusRow - 1, current.focusColumn, event.shiftKey)
      break
    case 'ArrowDown':
      focusGridCell(current.focusRow + 1, current.focusColumn, event.shiftKey)
      break
    case 'ArrowLeft':
      focusGridCell(current.focusRow, current.focusColumn - 1, event.shiftKey)
      break
    case 'ArrowRight':
      focusGridCell(current.focusRow, current.focusColumn + 1, event.shiftKey)
      break
    case 'Home':
      focusGridCell(event.ctrlKey || event.metaKey ? 0 : current.focusRow, 0, event.shiftKey)
      break
    case 'End':
      focusGridCell(
        event.ctrlKey || event.metaKey ? renderedRows.value.length - 1 : current.focusRow,
        visibleFields.value.length - 1,
        event.shiftKey
      )
      break
    case 'PageUp':
      focusGridCell(current.focusRow - GRID_PAGE_ROWS, current.focusColumn, event.shiftKey)
      break
    case 'PageDown':
      focusGridCell(current.focusRow + GRID_PAGE_ROWS, current.focusColumn, event.shiftKey)
      break
    case 'Escape':
      selection.value = null
      break
    default:
      handled = false
  }
  if (handled) event.preventDefault()
}

function closeResultCellMenu() {
  if (!resultCellMenu.value.show) return
  resultCellMenu.value = { ...resultCellMenu.value, show: false }
}

function openResultCellMenu(event, kind, rowIndex, fieldName) {
  const result = props.tab.queryResult
  if (!result) return
  const row = kind === 'insert' ? result.rowInserts?.[rowIndex] : displayRows.value[rowIndex]
  if (!row) return
  if (kind === 'row' && !isCellSelected(rowIndex, fieldName)) {
    const columnIndex = visibleFields.value.findIndex((field) => field.name === fieldName)
    if (columnIndex >= 0) {
      selection.value = {
        anchorRow: rowIndex,
        anchorColumn: columnIndex,
        focusRow: rowIndex,
        focusColumn: columnIndex
      }
    }
  }
  resultCellMenu.value = { show: true, x: event.clientX, y: event.clientY, kind, row, rowIndex, field: fieldName }
  nextTick(() => focusFirstMenuItem(resultCellMenuRef.value))
}

function onResultMenuKeydown(event) {
  handleMenuKeydown(event, resultCellMenuRef.value, closeResultCellMenu)
}

function clipboardTextOf(value) {
  return value === null || value === undefined ? '' : formatCellViewerText(value)
}

async function copyWithToast(text, message) {
  const copied = await copyToClipboard(text)
  await showMessage(copied ? message : t('复制失败'), copied ? 'success' : 'error')
}

async function copyMenuCell() {
  const menu = resultCellMenu.value
  const text = clipboardTextOf(getResultCellValue(props.tab.queryResult, menu.row, menu.field))
  closeResultCellMenu()
  await copyWithToast(text, t('已复制单元格'))
}

async function copyMenuSelection() {
  closeResultCellMenu()
  await copyGridSelection()
}

async function copyMenuRow() {
  const menu = resultCellMenu.value
  const result = props.tab.queryResult
  const fields = result?.fields || []
  const text = fields.map((field) => clipboardTextOf(getResultCellValue(result, menu.row, field.name))).join('\t')
  closeResultCellMenu()
  await copyWithToast(text, t('已复制整行'))
}

const menuInsertSql = computed(() => Boolean(props.tab.queryResult?.editSource?.tableName))

async function copyMenuInsertSql() {
  const menu = resultCellMenu.value
  const result = props.tab.queryResult
  const source = result?.editSource
  closeResultCellMenu()
  if (!source?.tableName) return
  const engine = source.engine || 'mysql'
  const table = quoteIdentifier(source.tableName, engine)
  const tableRef =
    engine === 'mysql' && source.database ? `${quoteIdentifier(source.database, engine)}.${table}` : table
  const fields = result.fields || []
  const columns = fields.map((field) => quoteIdentifier(field.name, engine)).join(', ')
  const values = fields
    .map((field) => escapeSqlValue(getResultCellValue(result, menu.row, field.name), engine))
    .join(', ')
  await copyWithToast(`INSERT INTO ${tableRef} (${columns}) VALUES (${values});`, t('已复制 INSERT 语句'))
}

const isMenuCellEditable = computed(() => {
  const menu = resultCellMenu.value
  const result = props.tab.queryResult
  if (menu.kind !== 'row' || !result?.editMode || !canEditResult(result) || !menu.row) return false
  if (isResultRowDeleted(result, menu.row)) return false
  return isEditableResultField(result, menu.field)
})

const isMenuCellEdited = computed(() => {
  const menu = resultCellMenu.value
  if (menu.kind !== 'row' || !menu.row) return false
  return isResultCellEdited(props.tab.queryResult, menu.row, menu.field)
})

function applyMenuSetNull() {
  const menu = resultCellMenu.value
  const result = props.tab.queryResult
  closeResultCellMenu()
  if (!result || !menu.row) return
  if (menu.kind === 'insert') setResultNewRowNull(result, menu.rowIndex, menu.field)
  else setResultCellNull(result, menu.row, menu.field)
}

function applyMenuClearEdit() {
  const menu = resultCellMenu.value
  closeResultCellMenu()
  clearResultCellEdit(props.tab.queryResult, menu.row, menu.field)
}

function revealErrorLocation(tab) {
  const location = tab.queryResult?.errorLocation
  if (!location) return
  tab.editorRef?.revealPosition?.(location.line, location.column)
}

function onDocumentPointerDown(event) {
  if (!resultCellMenu.value.show) return
  if (resultCellMenuRef.value?.contains(event.target)) return
  closeResultCellMenu()
}

function onDocumentKeydown(event) {
  if (event.key !== 'Escape') return
  closeResultCellMenu()
  selection.value = null
}

onMounted(() => {
  window.addEventListener('mousedown', onDocumentPointerDown)
  window.addEventListener('keydown', onDocumentKeydown)
})

onUnmounted(() => {
  window.removeEventListener('mousedown', onDocumentPointerDown)
  window.removeEventListener('keydown', onDocumentKeydown)
})

watch(
  () => (props.tab.queryResult?.fields || []).map((field) => field.name).join('\u0000'),
  () => {
    sortState.value = []
    resultSearch.value = ''
    hiddenColumns.value = new Set()
    selection.value = null
    renderLimit.value = 500
    closeResultCellMenu()
  }
)

watch(
  () => [props.tab.connectionName, props.tab.database].join('|'),
  () => {
    columnWidths.value = loadColumnWidths()
  }
)
</script>
