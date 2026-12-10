import { hoverTooltip } from '@codemirror/view'
import { NodeSqlParser, SqlStructureAnalyzer, sqlExtension } from '@marimo-team/codemirror-sql'
import commonKeywords from '@marimo-team/codemirror-sql/data/common-keywords.json'
import { computed, ref, watch } from 'vue'
import { isRoutineDdl, splitSqlStatementRanges } from '@shared/sqlStatements'
import { highlightSqlToHtml } from '@/utils/sqlHighlight'
import { dbGetTableMeta, dbQueryTables } from '@/ipc'
import { t } from '@/i18n'
import { buildTableNamespace, collectQualifierNames, matchDatabaseName, qualifierBefore } from './sqlNamespace'

// 语法诊断与表结构悬浮：解析器、语义检查扩展、表名 DDL 提示
// @ts-expect-error 基类把 extractStatements 标为 private，但运行时是普通方法；按运行时行为覆写
class MysqlStructureAnalyzer extends SqlStructureAnalyzer {
  async extractStatements(content, state) {
    const statements: any[] = []
    for (const range of splitSqlStatementRanges(content)) {
      const fromLine = state.doc.lineAt(range.from)
      const toLine = state.doc.lineAt(range.to)
      const statement = {
        from: range.from,
        to: range.to,
        lineFrom: fromLine.number,
        lineTo: toLine.number,
        content: range.text,
        type: (this as any).determineStatementType(range.text),
        isValid: true,
        errors: []
      }
      // node-sql-parser cannot parse MySQL routine bodies; skip them so the
      // body's semicolons don't surface bogus syntax errors.
      if (!isRoutineDdl(range.text)) {
        const result = await (this as any).parser.parse(range.text, { state })
        statement.isValid = result.success
        statement.errors = result.errors ?? []
      }
      statements.push(statement)
    }
    return statements
  }
}

const DDL_CACHE_TTL = 60 * 1000

const SQL_TOKEN_VARS = [
  ['--sql-keyword', 'keyword'],
  ['--sql-type', 'type'],
  ['--sql-string', 'string'],
  ['--sql-number', 'number'],
  ['--sql-identifier', 'variable'],
  ['--sql-comment', 'comment'],
  ['--sql-function', 'function']
]

function applySqlTokenVars(dom, config) {
  for (const [name, key] of SQL_TOKEN_VARS) {
    if (config[key]) dom.style.setProperty(name, config[key])
  }
}

export function useSqlSchema({ props, editorSettings, getActiveThemePreset, getHoverTheme }) {
  const sqlParser = new NodeSqlParser({
    getParserOptions: () => ({ database: 'MySQL', parseOptions: { includeLocations: true } })
  })

  const sqlStructureAnalyzer = new MysqlStructureAnalyzer(sqlParser)

  const ddlCache = new Map()

  // 跨库命名空间：只按需加载 SQL 里出现过的库，避免为每个库都拉一遍结构
  const extraSchemas = ref<Record<string, any>>({})
  const databaseLoads = new Map<string, Promise<void>>()

  // 同一库复用同一个 promise：补全需要 await 命名空间到位后再给候选
  function loadDatabaseNamespace(databaseName) {
    if (!props.connectionName || !databaseName) return Promise.resolve()
    const key = `${props.connectionName}\u0000${databaseName}`
    const pending = databaseLoads.get(key)
    if (pending) return pending
    const promise = dbQueryTables(props.connectionName, databaseName)
      .then((result) => {
        const tableNames = result?.success ? result.tables || [] : []
        if (!tableNames.length) return
        extraSchemas.value = {
          ...extraSchemas.value,
          [databaseName]: buildTableNamespace(tableNames)
        }
      })
      .catch(() => {})
    databaseLoads.set(key, promise)
    return promise
  }

  // 当前库的表仍挂在根级（非限定名照旧可用），同时挂一份到库名下供 `库.表` 解析
  const namespaceSchema = computed(() => {
    const current = props.schema || {}
    const merged: Record<string, any> = { ...current }
    if (props.database && Object.keys(current).length) merged[props.database] = current
    return { ...merged, ...extraSchemas.value }
  })

  function scanReferencedDatabases(text) {
    if (!props.connectionName || !text || !props.databases?.length) return
    for (const qualifier of collectQualifierNames(text)) {
      const databaseName = matchDatabaseName(qualifier, props.databases)
      if (databaseName && databaseName !== props.database) void loadDatabaseNamespace(databaseName)
    }
  }

  watch(
    () => props.connectionName,
    () => {
      extraSchemas.value = {}
      databaseLoads.clear()
      ddlCache.clear()
    }
  )

  function tableCandidates(databaseName) {
    if (databaseName && databaseName !== props.database) {
      const namespace = extraSchemas.value[databaseName]
      if (!namespace) {
        void loadDatabaseNamespace(databaseName)
        return null
      }
      return Object.keys(namespace)
    }
    return [...(props.tables || []), ...Object.keys(props.schema || {})]
  }

  function resolveTableName(word, databaseName = '') {
    const name = word.replace(/[`"[\]]/g, '')
    if (!name) return ''
    const list = tableCandidates(databaseName)
    if (!list) return ''
    const candidates = new Set(list)
    if (candidates.has(name)) return name
    const lower = name.toLowerCase()
    for (const candidate of candidates) {
      if (candidate.toLowerCase() === lower) return candidate
    }
    return ''
  }

  function loadTableDdl(tableName, databaseName = '') {
    const database = databaseName || props.database
    if (!props.connectionName || !database) return Promise.resolve('')
    const key = `${props.connectionName}\u0000${database}\u0000${tableName}`
    const cached = ddlCache.get(key)
    if (cached && Date.now() - cached.time < DDL_CACHE_TTL) return cached.promise
    const promise = dbGetTableMeta(props.connectionName, database, tableName)
      .then((result) => (result?.success && result.ddl ? result.ddl : ''))
      .catch(() => '')
    ddlCache.set(key, { time: Date.now(), promise })
    return promise
  }

  function createDdlTooltip(tableName, ddl, databaseName = '') {
    const dom = document.createElement('div')
    dom.className = 'cm-ntb-ddl'
    const title = document.createElement('div')
    title.className = 'cm-ntb-ddl-title'
    title.textContent = `DDL · ${databaseName ? `${databaseName}.${tableName}` : tableName}`
    dom.appendChild(title)
    if (ddl) {
      const code = document.createElement('pre')
      code.className = 'cm-ntb-ddl-code sql-highlight'
      code.innerHTML = highlightSqlToHtml(ddl)
      dom.appendChild(code)
      const preset = getActiveThemePreset()
      if (preset) applySqlTokenVars(dom, preset.config)
    } else {
      const empty = document.createElement('div')
      empty.className = 'cm-ntb-ddl-empty'
      empty.textContent = t('暂无 DDL，或当前连接不可用')
      dom.appendChild(empty)
    }
    return dom
  }

  function ddlHoverExtension() {
    return hoverTooltip(
      async (view, pos, side) => {
        if (!props.connectionName || !props.database) return null
        const line = view.state.doc.lineAt(pos)
        let start = pos
        let end = pos
        while (start > line.from && /[\w$`"]/.test(line.text[start - line.from - 1] ?? '')) start--
        while (end < line.to && /[\w$`"]/.test(line.text[end - line.from] ?? '')) end++
        if ((start === pos && side < 0) || (end === pos && side > 0)) return null
        const word = line.text.slice(start - line.from, end - line.from)
        const qualifier = qualifierBefore(line.text, start - line.from)
        const databaseName = matchDatabaseName(qualifier, props.databases)
        const tableName = resolveTableName(word, databaseName)
        if (!tableName) return null
        const ddl = await loadTableDdl(tableName, databaseName)
        return {
          pos: start,
          end,
          above: true,
          create: () => ({ dom: createDdlTooltip(tableName, ddl, databaseName) })
        }
      },
      { hoverTime: 350 }
    )
  }

  function buildSqlExtension() {
    const settings = editorSettings.value
    return sqlExtension({
      enableSemanticLinting: settings.diagnostics,
      linterConfig: {
        delay: 600,
        parser: sqlParser,
        structureAnalyzer: sqlStructureAnalyzer as unknown as SqlStructureAnalyzer
      },
      semanticLinterConfig: {
        delay: 600,
        parser: sqlParser,
        structureAnalyzer: sqlStructureAnalyzer as unknown as SqlStructureAnalyzer,
        severity: {
          unknownTable: 'warning',
          unknownColumn: 'warning',
          ambiguousColumn: 'warning'
        }
      },
      gutterConfig: {
        width: 3,
        backgroundColor: 'rgba(var(--accent-rgb), 0.55)',
        // The library's gutter analyzer splits on ';' and cannot know a routine body, so it would mark valid procedures invalid.
        showInvalid: false,
        hideWhenNotFocused: true
      },
      hoverConfig: {
        hoverTime: 300,
        keywords: commonKeywords.keywords,
        enableTables: !settings.hover_ddl,
        theme: getHoverTheme()
      }
    })
  }

  return {
    sqlParser,
    sqlStructureAnalyzer,
    buildSqlExtension,
    ddlHoverExtension,
    namespaceSchema,
    scanReferencedDatabases,
    ensureDatabaseNamespace: loadDatabaseNamespace
  }
}
