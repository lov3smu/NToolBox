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
              <button
                v-if="searchTerm"
                class="result-search-btn result-search-filter"
                :class="{ active: searchFilterActive }"
                :title="t('仅显示包含关键词的行')"
                :aria-pressed="searchFilterActive"
                @click="toggleSearchFilter"
              >
                <AppIcon name="filter" />
              </button>
              <span
                v-if="searchTerm"
                class="result-search-count"
                :title="
                  searchMatches?.truncated ? t('匹配数过多，仅显示前 {p0} 处结果', { p0: SEARCH_MATCH_LIMIT }) : ''
                "
              >
                {{ searchMatchLabel }}
              </span>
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
            <div v-if="visibleFields.length > 1" class="result-freeze">
              <AppIcon name="columns" class="result-freeze-icon" />
              <AppSelect
                :model-value="frozenCount"
                class="result-freeze-select"
                size="xs"
                :title="t('冻结列')"
                :options="frozenOptions"
                @change="setFrozenCount"
              />
            </div>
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
              <table
                :class="[
                  'result-table',
                  { 'editable-table': tab.queryResult.editMode, 'has-frozen-columns': frozenCount > 0 }
                ]"
              >
                <thead>
                  <tr>
                    <th
                      v-if="tab.queryResult.editMode"
                      class="row-select-col"
                      :class="{ 'is-frozen': frozenCount > 0 }"
                      :style="frozenCount > 0 ? { left: '0px' } : undefined"
                    >
                      <AppCheckbox
                        :model-value="isAllResultRowsSelected(tab.queryResult)"
                        :disabled="tab.queryResult.saving"
                        :title="t('全选当前页')"
                        @change="toggleAllResultRows(tab.queryResult, $event.target.checked)"
                      />
                    </th>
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
                        { 'is-frozen': isFrozenField(field.name) }
                      ]"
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
                    <td
                      v-if="tab.queryResult.editMode"
                      class="row-select-col"
                      :class="{ 'is-frozen': frozenCount > 0 }"
                      :style="frozenCount > 0 ? { left: '0px' } : undefined"
                    >
                      <AppCheckbox
                        :model-value="isResultRowSelected(tab.queryResult, row)"
                        :disabled="isResultRowDeleted(tab.queryResult, row) || tab.queryResult.saving"
                        @change="toggleResultRowSelection(tab.queryResult, row)"
                      />
                    </td>
                    <td
                      class="row-index-col"
                      :class="{ 'is-frozen': frozenCount > 0 }"
                      :style="frozenCount > 0 ? { left: rowIndexLeftStyle } : undefined"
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
                    <td
                      class="row-select-col"
                      :class="{ 'is-frozen': frozenCount > 0 }"
                      :style="frozenCount > 0 ? { left: '0px' } : undefined"
                    >
                      <span class="insert-badge">+</span>
                    </td>
                    <td
                      class="row-index-col"
                      :class="{ 'is-frozen': frozenCount > 0 }"
                      :style="frozenCount > 0 ? { left: rowIndexLeftStyle } : undefined"
                    >
                      {{ t('新') }}
                    </td>
                    <td
                      v-for="field in visibleFields"
                      :key="field.name"
                      :class="{ 'is-frozen': isFrozenField(field.name) }"
                      :style="columnStyle(field.name)"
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
      <div role="menuitem" class="menu-item" @click="copyMenuRowJson()">
        <AppIcon name="code" />
        {{ t('复制整行为 JSON') }}
      </div>
      <div v-if="selectionCellCount > 1" role="menuitem" class="menu-item" @click="copyMenuSelectionJson()">
        <AppIcon name="code" />
        {{ t('复制选区为 JSON') }}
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

<script setup lang="ts">
import { inject } from 'vue'
import { t } from '@/i18n'
import SqlEditor from './SqlEditor/SqlEditor.vue'
import QueryChart from './QueryChart/QueryChart.vue'
import { SendToMenu, InlineAiDialog, AppIcon, AppButton, AppInput, AppSelect, AppCheckbox } from '@/components'
import TypedCellInput from './TypedCellInput.vue'
import { formatCellInput } from '../cellFormat'
import { cellEditorKind } from '../cellEditing'
import { formatStatNumber, SEARCH_MATCH_LIMIT } from '../resultGrid'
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
  deleteSelectedResultRows,
  discardResultChanges,
  hasResultPendingChanges,
  isAllResultRowsSelected,
  isResultCellEdited,
  isResultRowDeleted,
  isResultRowSelected,
  isResultRowUpdated,
  pendingResultCounts,
  previewResultChanges,
  removeResultNewRow,
  restoreResultDeletedRow,
  saveResultChanges,
  setResultNewRowValue,
  toggleAllResultRows,
  toggleResultEditMode,
  toggleResultRowSelection,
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
  selectionRowCount,
  selectionColumnCount,
  selectionCellCount,
  selectionStats,
  tableScrollRef,
  toggleSearchFilter,
  renderMore,
  sortOrder,
  sortClasses,
  toggleResultSort,
  isSearchHit,
  isSearchActive,
  jumpToMatch,
  rowNumberOf,
  isCellSelected,
  onResultCellClick,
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
  hideColumn,
  showAllColumns,
  resultCellMenuRef,
  resultCellMenu,
  openResultCellMenu,
  onResultMenuKeydown,
  copyMenuCell,
  copyMenuSelection,
  copyMenuRow,
  copyMenuRowJson,
  copyMenuSelectionJson,
  menuInsertSql,
  copyMenuInsertSql,
  isMenuCellEditable,
  isMenuCellEdited,
  applyMenuSetNull,
  applyMenuClearEdit
} = useQueryTabResults(props)
</script>
