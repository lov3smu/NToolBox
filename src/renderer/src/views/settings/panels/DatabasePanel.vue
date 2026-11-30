<template>
  <section class="setting-section">
    <div class="setting-section-head">
      <h3 class="setting-section-title">{{ t('数据显示') }}</h3>
      <span class="setting-section-desc">{{ t('结果网格中空值与日期的显示方式') }}</span>
    </div>
    <div class="setting-section-body">
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('NULL 显示') }}</span>
          <span class="setting-row-desc">{{ t('结果网格中空值的呈现方式，仅影响显示，不改动数据') }}</span>
        </div>
        <div class="setting-row-control">
          <SettingSelect
            v-model="databaseNullText"
            :options="databaseNullTextOptions"
            :placeholder="t('选择显示方式')"
          />
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('日期格式') }}</span>
          <span class="setting-row-desc">{{ t('日期时间类型字段在结果网格与单元格查看器中的显示格式') }}</span>
        </div>
        <div class="setting-row-control">
          <SettingSelect
            v-model="databaseDateFormat"
            :options="databaseDateFormatOptions"
            :placeholder="t('选择日期格式')"
          />
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('行密度') }}</span>
          <span class="setting-row-desc">{{ t('结果网格的行高与内边距，紧凑模式一屏显示更多行') }}</span>
        </div>
        <div class="setting-row-control">
          <SettingSelect
            v-model="databaseRowDensity"
            :options="databaseRowDensityOptions"
            :placeholder="t('选择行密度')"
          />
        </div>
      </div>
    </div>
  </section>

  <section class="setting-section">
    <div class="setting-section-head">
      <h3 class="setting-section-title">{{ t('查询与分页') }}</h3>
      <span class="setting-section-desc">{{ t('打开表数据与保留查询历史时的默认行为') }}</span>
    </div>
    <div class="setting-section-body">
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('默认分页大小') }}</span>
          <span class="setting-row-desc">{{ t('打开表数据时每页加载的行数，可在标签页内临时调整') }}</span>
        </div>
        <div class="setting-row-control">
          <SettingSelect v-model="databasePageSize" :options="databasePageSizeOptions" :placeholder="t('选择行数')" />
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('查询超时') }}</span>
          <span class="setting-row-desc">{{
            t('单条查询的最长执行时间，超时后自动中断；选择「不限制」时只可手动取消')
          }}</span>
        </div>
        <div class="setting-row-control">
          <SettingSelect
            v-model="databaseQueryTimeout"
            :options="databaseQueryTimeoutOptions"
            :placeholder="t('选择超时')"
          />
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('自动追加 LIMIT') }}</span>
          <span class="setting-row-desc">{{ t('查询未包含 LIMIT 时自动限制返回行数，避免一次拉取过多数据') }}</span>
        </div>
        <div class="setting-row-control">
          <AppSwitch v-model="databaseQueryAutoLimit" />
        </div>
      </div>
      <div v-if="databaseQueryAutoLimit" class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('自动 LIMIT 行数') }}</span>
          <span class="setting-row-desc">{{ t('自动追加 LIMIT 时默认返回的最大行数，可在查询标签页内临时调整') }}</span>
        </div>
        <div class="setting-row-control">
          <SettingSelect
            v-model="databaseQueryLimitRows"
            :options="databaseQueryLimitRowsOptions"
            :placeholder="t('选择行数')"
          />
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('查询历史条数') }}</span>
          <span class="setting-row-desc">{{ t('本地保留的查询历史条数，超出后自动清理最早的记录') }}</span>
        </div>
        <div class="setting-row-control">
          <SettingSelect
            v-model="databaseHistoryLimit"
            :options="databaseHistoryLimitOptions"
            :placeholder="t('选择条数')"
          />
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('出错停止后续语句') }}</span>
          <span class="setting-row-desc">{{ t('执行多段脚本时，某条语句失败后不再执行剩余语句') }}</span>
        </div>
        <div class="setting-row-control">
          <AppSwitch v-model="databaseStopOnError" />
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('精确统计行数') }}</span>
          <span class="setting-row-desc">{{ t('表数据分页显示精确总数；关闭后使用估算值，超大表打开更快') }}</span>
        </div>
        <div class="setting-row-control">
          <AppSwitch v-model="databaseExactCount" />
        </div>
      </div>
    </div>
  </section>

  <section class="setting-section">
    <div class="setting-section-head">
      <h3 class="setting-section-title">{{ t('刷新与传输') }}</h3>
      <span class="setting-section-desc">{{ t('实例状态轮询与数据传输的默认参数') }}</span>
    </div>
    <div class="setting-section-body">
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('自动刷新间隔') }}</span>
          <span class="setting-row-desc">{{ t('实例状态与会话面板的轮询间隔，选择「关闭」仅手动刷新') }}</span>
        </div>
        <div class="setting-row-control">
          <SettingSelect
            v-model="databaseRefreshInterval"
            :options="databaseRefreshIntervalOptions"
            :placeholder="t('选择间隔')"
          />
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('后台暂停轮询') }}</span>
          <span class="setting-row-desc">{{ t('应用窗口隐藏时暂停实例状态与会话轮询，回到前台后立即刷新') }}</span>
        </div>
        <div class="setting-row-control">
          <AppSwitch v-model="databasePausePollingHidden" />
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('断线自动重连') }}</span>
          <span class="setting-row-desc">{{ t('查询因连接断开失败时自动重连并重试一次') }}</span>
        </div>
        <div class="setting-row-control">
          <AppSwitch v-model="databaseAutoReconnect" />
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('默认批量大小') }}</span>
          <span class="setting-row-desc">{{ t('数据传输时每批读取与写入的行数，可在传输对话框中临时调整') }}</span>
        </div>
        <div class="setting-row-control">
          <SettingSelect
            v-model="databaseTransferBatchSize"
            :options="databaseTransferBatchSizeOptions"
            :placeholder="t('选择批量')"
          />
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('导出默认行数') }}</span>
          <span class="setting-row-desc">{{ t('导出表数据时的最大行数，超出部分会被截断') }}</span>
        </div>
        <div class="setting-row-control">
          <SettingSelect
            v-model="databaseExportRows"
            :options="databaseExportRowsOptions"
            :placeholder="t('选择行数')"
          />
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('CSV 分隔符') }}</span>
          <span class="setting-row-desc">{{ t('导出 CSV 时的列分隔符，可在导出对话框中临时调整') }}</span>
        </div>
        <div class="setting-row-control">
          <SettingSelect
            v-model="databaseExportDelimiter"
            :options="databaseExportDelimiterOptions"
            :placeholder="t('选择分隔符')"
          />
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('导出文件编码') }}</span>
          <span class="setting-row-desc">{{ t('导出 CSV 时使用的编码，带 BOM 可避免 Excel 打开中文乱码') }}</span>
        </div>
        <div class="setting-row-control">
          <SettingSelect
            v-model="databaseExportEncoding"
            :options="databaseExportEncodingOptions"
            :placeholder="t('选择编码')"
          />
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('导出包含表头') }}</span>
          <span class="setting-row-desc">{{ t('导出 CSV 时首行写入列名') }}</span>
        </div>
        <div class="setting-row-control">
          <AppSwitch v-model="databaseExportHeader" />
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('导入文件编码') }}</span>
          <span class="setting-row-desc">{{ t('读取 CSV / JSON 文件时的编码，自动识别按 BOM 判断') }}</span>
        </div>
        <div class="setting-row-control">
          <SettingSelect
            v-model="databaseImportEncoding"
            :options="databaseImportEncodingOptions"
            :placeholder="t('选择编码')"
          />
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('导入使用事务') }}</span>
          <span class="setting-row-desc">{{ t('导入遇到错误时回滚本次写入，避免写入部分数据') }}</span>
        </div>
        <div class="setting-row-control">
          <AppSwitch v-model="databaseImportTransaction" />
        </div>
      </div>
    </div>
  </section>

  <section class="setting-section">
    <div class="setting-section-head">
      <h3 class="setting-section-title">{{ t('安全与审计') }}</h3>
    </div>
    <div class="setting-section-body">
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('安全模式') }}</span>
          <span class="setting-row-desc">{{ t('拦截 UPDATE、DELETE 等高风险语句，避免误操作') }}</span>
        </div>
        <div class="setting-row-control">
          <AppSwitch v-model="databaseSafeMode" />
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('SQL 审计') }}</span>
          <span class="setting-row-desc">{{ t('执行前按规则检查脚本，提示潜在风险') }}</span>
        </div>
        <div class="setting-row-control">
          <AppSwitch v-model="databaseAuditEnabled" />
        </div>
      </div>
      <div v-if="databaseAuditEnabled" class="audit-rule-list">
        <label v-for="rule in sqlAuditRules" :key="rule.id" class="audit-rule-item">
          <span class="audit-rule-text">
            <span class="audit-rule-head">
              <span class="audit-rule-name">{{ t(rule.label) }}</span>
              <span class="audit-rule-level" :class="rule.level">
                {{ rule.level === 'error' ? t('拦截级') : t('提示级') }}
              </span>
            </span>
            <span class="audit-rule-desc">{{ t(rule.description) }}</span>
          </span>
          <AppSwitch v-model="databaseAuditRules[rule.id]" />
        </label>
        <label class="audit-rule-item audit-rule-strict">
          <span class="audit-rule-text">
            <span class="audit-rule-head">
              <span class="audit-rule-name">{{ t('严格模式') }}</span>
            </span>
            <span class="audit-rule-desc">{{ t('出现拦截级问题时禁止执行，只能返回修改') }}</span>
          </span>
          <AppSwitch v-model="databaseAuditStrict" />
        </label>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('操作日志') }}</span>
          <span class="setting-row-desc">{{ t('记录数据库中的建表、改表与数据变更操作') }}</span>
        </div>
        <div class="setting-row-control">
          <AppSwitch v-model="databaseOperationLogEnabled" />
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('审计日志上限') }}</span>
          <span class="setting-row-desc">{{ t('操作审计日志的最大占用，超出后自动清理最旧记录') }}</span>
        </div>
        <div class="setting-row-control">
          <SettingSelect
            v-model="databaseAuditMaxMb"
            :options="databaseAuditMaxMbOptions"
            :placeholder="t('选择体积')"
          />
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('新连接默认只读') }}</span>
          <span class="setting-row-desc">{{ t('新建连接时默认开启只读模式，阻止写操作') }}</span>
        </div>
        <div class="setting-row-control">
          <AppSwitch v-model="databaseDefaultReadonly" />
        </div>
      </div>
    </div>
  </section>

  <section class="setting-section">
    <div class="setting-section-head">
      <h3 class="setting-section-title">{{ t('编辑器') }}</h3>
    </div>
    <div class="setting-section-body">
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('编辑器主题') }}</span>
          <span class="setting-row-desc">{{ t('SQL 编辑器的配色方案') }}</span>
        </div>
        <div class="setting-row-control">
          <SettingSelect
            v-model="databaseEditor.theme"
            :options="databaseEditorThemes"
            :placeholder="t('选择编辑器主题')"
          />
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('编辑器字号') }}</span>
          <span class="setting-row-desc">{{ t('SQL 编辑器的文字大小') }}</span>
        </div>
        <div class="setting-row-control">
          <SettingSelect
            v-model="databaseEditorFontSize"
            :options="databaseEditorFontSizeOptions"
            :placeholder="t('选择字号')"
          />
        </div>
      </div>
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t('Tab 宽度') }}</span>
          <span class="setting-row-desc">{{ t('SQL 编辑器中制表符与缩进的宽度') }}</span>
        </div>
        <div class="setting-row-control">
          <SettingSelect
            v-model="databaseEditorTabSize"
            :options="databaseEditorTabSizeOptions"
            :placeholder="t('选择宽度')"
          />
        </div>
      </div>
      <div v-for="option in databaseEditorOptions" :key="option.key" class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t(option.label) }}</span>
          <span class="setting-row-desc">{{ t(option.description) }}</span>
        </div>
        <div class="setting-row-control">
          <AppSwitch v-model="databaseEditor[option.key]" />
        </div>
      </div>
    </div>
  </section>
</template>

<script setup>
import { inject } from 'vue'
import { t } from '@/i18n'
import AppSwitch from '@/components/AppSwitch.vue'
import SettingSelect from '@/components/settings/SettingSelect.vue'
import { SETTINGS_CONTEXT } from '../settingsContext'

const {
  databaseAuditEnabled,
  databaseAuditMaxMb,
  databaseAuditMaxMbOptions,
  databaseAuditRules,
  databaseAuditStrict,
  databaseAutoReconnect,
  databaseDateFormat,
  databaseDateFormatOptions,
  databaseDefaultReadonly,
  databaseEditor,
  databaseEditorFontSize,
  databaseEditorFontSizeOptions,
  databaseEditorOptions,
  databaseEditorTabSize,
  databaseEditorTabSizeOptions,
  databaseEditorThemes,
  databaseExactCount,
  databaseExportDelimiter,
  databaseExportDelimiterOptions,
  databaseExportEncoding,
  databaseExportEncodingOptions,
  databaseExportHeader,
  databaseExportRows,
  databaseExportRowsOptions,
  databaseHistoryLimit,
  databaseHistoryLimitOptions,
  databaseImportEncoding,
  databaseImportEncodingOptions,
  databaseImportTransaction,
  databaseNullText,
  databaseNullTextOptions,
  databaseOperationLogEnabled,
  databasePageSize,
  databasePageSizeOptions,
  databasePausePollingHidden,
  databaseQueryAutoLimit,
  databaseQueryLimitRows,
  databaseQueryLimitRowsOptions,
  databaseQueryTimeout,
  databaseQueryTimeoutOptions,
  databaseRefreshInterval,
  databaseRefreshIntervalOptions,
  databaseRowDensity,
  databaseRowDensityOptions,
  databaseSafeMode,
  databaseStopOnError,
  databaseTransferBatchSize,
  databaseTransferBatchSizeOptions,
  sqlAuditRules
} = inject(SETTINGS_CONTEXT)
</script>
