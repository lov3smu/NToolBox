export const TABLE_CHARSETS = Object.freeze(['utf8mb4', 'utf8mb3', 'gbk', 'gb18030', 'big5', 'latin1', 'ascii'])

export const MYSQL_COLUMN_TYPES = Object.freeze([
  'INT',
  'BIGINT',
  'TINYINT',
  'SMALLINT',
  'VARCHAR(255)',
  'CHAR(32)',
  'TEXT',
  'LONGTEXT',
  'DECIMAL(10,2)',
  'DATETIME',
  'TIMESTAMP',
  'DATE',
  'TIME',
  'JSON',
  'BLOB'
])

export const POSTGRES_COLUMN_TYPES = Object.freeze([
  'INTEGER',
  'BIGINT',
  'SMALLINT',
  'SERIAL',
  'BIGSERIAL',
  'VARCHAR(255)',
  'TEXT',
  'NUMERIC(10,2)',
  'BOOLEAN',
  'TIMESTAMP',
  'TIMESTAMPTZ',
  'DATE',
  'TIME',
  'JSONB',
  'UUID',
  'BYTEA'
])

export const FK_ACTION_OPTIONS = Object.freeze(['RESTRICT', 'CASCADE', 'SET NULL', 'NO ACTION'])
export const FK_ACTIONS = Object.freeze([...FK_ACTION_OPTIONS, 'SET DEFAULT'])

const COLUMN_TYPE_PATTERN = /^[A-Za-z0-9_]+(\s*\([0-9,\s]+\))?(\s+unsigned)?(\s+zerofill)?$/i

export function isPostgresEngine(engine) {
  return engine === 'postgres'
}

export function columnTypeOptions(engine) {
  return isPostgresEngine(engine) ? POSTGRES_COLUMN_TYPES : MYSQL_COLUMN_TYPES
}

export function isValidColumnType(type) {
  return COLUMN_TYPE_PATTERN.test(String(type || '').trim())
}

// utf8 为 MySQL 旧别名，主进程仍接受；UI 只提供 TABLE_CHARSETS
export function isSafeTableCharset(value) {
  const charset = String(value || '')
    .trim()
    .toLowerCase()
  return charset === 'utf8' || TABLE_CHARSETS.includes(charset)
}

export function isValidFkAction(value) {
  return FK_ACTIONS.includes(
    String(value || '')
      .trim()
      .toUpperCase()
  )
}

export class TableDesignError extends Error {
  key: string
  params: any

  constructor(key: string, params: any = {}) {
    super(key)
    this.name = 'TableDesignError'
    this.key = key
    this.params = params
  }
}

export function formatTableDesignError(error, translate) {
  if (error instanceof TableDesignError) return translate(error.key, error.params)
  return error?.message || String(error)
}

export function createDesignColumn(engine, overrides: any = {}): any {
  return {
    existed: false,
    originalName: '',
    name: '',
    type: isPostgresEngine(engine) ? 'INTEGER' : 'VARCHAR(255)',
    nullable: true,
    primaryKey: false,
    autoIncrement: false,
    defaultValue: '',
    originalDefault: undefined,
    comment: '',
    originalComment: '',
    originalNullable: true,
    originalAutoIncrement: false,
    deleted: false,
    ...overrides
  }
}

export function createDesignIndex(overrides: any = {}) {
  return {
    existed: false,
    originalName: '',
    name: '',
    columns: '',
    unique: false,
    originalColumns: '',
    originalUnique: false,
    deleted: false,
    ...overrides
  }
}

export function createDesignForeignKey(overrides: any = {}) {
  return {
    name: '',
    column: '',
    refTable: '',
    refColumns: '',
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
    ...overrides
  }
}

export function applyPrimaryKeyRule(column) {
  if (column?.primaryKey) column.nullable = false
}

export function applyAutoIncrementRule(column, engine) {
  if (!column) return
  if (isPostgresEngine(engine)) {
    column.autoIncrement = false
    return
  }
  if (column.autoIncrement) {
    column.primaryKey = true
    column.nullable = false
  }
}

export function designColumnNames(draft) {
  return (draft?.columns || [])
    .filter((column) => !column.deleted)
    .map((column) => column.name.trim())
    .filter(Boolean)
}

export function createTableDesignDraft(meta: any = {}, engine) {
  const postgres = isPostgresEngine(engine)
  const primaryKeys = meta.primaryKeys || []
  const collation = String(meta.info?.collation || '')
  return {
    columns: (meta.columns || []).map((column) => {
      const type = column.columnType || column.dataType
      return {
        existed: true,
        originalName: column.name,
        name: column.name,
        type,
        originalType: type,
        nullable: Boolean(column.nullable),
        primaryKey: primaryKeys.includes(column.name),
        autoIncrement: postgres ? false : Boolean(column.autoIncrement),
        defaultValue:
          column.defaultValue === null || column.defaultValue === undefined ? '' : String(column.defaultValue),
        originalDefault: column.defaultValue,
        comment: column.comment || '',
        originalComment: column.comment || '',
        originalNullable: Boolean(column.nullable),
        originalAutoIncrement: postgres ? false : Boolean(column.autoIncrement),
        deleted: false
      }
    }),
    indexes: (meta.indexes || [])
      .filter((index) => !index.primary)
      .map((index) => ({
        existed: true,
        originalName: index.name,
        name: index.name,
        columns: index.columns.join(', '),
        unique: Boolean(index.unique),
        originalColumns: index.columns.join(', '),
        originalUnique: Boolean(index.unique),
        deleted: false
      })),
    foreignKeys: (meta.foreignKeys || []).map((foreignKey) => ({
      name: foreignKey.name,
      columns: foreignKey.columns.map((item) => item.column).join(', '),
      refTable: foreignKey.refSchema ? `${foreignKey.refSchema}.${foreignKey.refTable}` : foreignKey.refTable,
      refColumns: foreignKey.columns.map((item) => item.refColumn).join(', '),
      updateRule: foreignKey.updateRule,
      deleteRule: foreignKey.deleteRule,
      drop: false
    })),
    newForeignKeys: [],
    comment: meta.info?.comment || '',
    originalComment: meta.info?.comment || '',
    charset: collation.split('_')[0] || 'utf8mb4',
    originalCharset: collation.split('_')[0] || 'utf8mb4'
  }
}

export function buildDesignColumnPayload(column: any = {}): any {
  const payload: any = {
    name: String(column.name || '').trim(),
    type: String(column.type || '').trim(),
    nullable: Boolean(column.nullable),
    autoIncrement: Boolean(column.autoIncrement),
    comment: String(column.comment || '').trim()
  }
  if (column.defaultValue !== '') {
    if (column.defaultValue !== undefined) payload.defaultValue = column.defaultValue
  } else if (column.existed && column.originalDefault === null) {
    payload.defaultValue = null
  }
  if (column.after) payload.after = column.after
  if (column.first) payload.first = true
  return payload
}

function designColumnChanged(column) {
  return (
    String(column.type || '').trim() !== String(column.originalType || '').trim() ||
    Boolean(column.nullable) !== Boolean(column.originalNullable) ||
    Boolean(column.autoIncrement) !== Boolean(column.originalAutoIncrement) ||
    String(column.comment || '').trim() !== String(column.originalComment || '').trim() ||
    String(column.defaultValue) !== String(column.originalDefault ?? '')
  )
}

function renameMappedColumns(text, renameMap) {
  return String(text || '')
    .split(',')
    .map((item) => {
      const name = item.trim()
      return renameMap.get(name) || name
    })
    .filter(Boolean)
}

export function buildTableDesignOperations({ draft, meta = {}, engine, database = '' }: any) {
  if (!draft) throw new TableDesignError('没有检测到结构变更')
  const postgres = isPostgresEngine(engine)
  const kept = draft.columns.filter((column) => !column.deleted)
  if (!kept.length) throw new TableDesignError('至少需要一个字段')

  const seen = new Set()
  for (const column of kept) {
    const name = column.name.trim()
    if (!name) throw new TableDesignError('字段名不能为空')
    if (seen.has(name.toLowerCase())) throw new TableDesignError('字段名重复: {p0}', { p0: name })
    seen.add(name)
    if (!column.type.trim()) throw new TableDesignError('字段 {p0} 缺少类型', { p0: name })
  }
  const autoColumns = kept.filter((column) => column.autoIncrement)
  if (autoColumns.length > 1) throw new TableDesignError('只能设置一个自增字段')
  if (autoColumns.length && !autoColumns[0].primaryKey) throw new TableDesignError('自增字段必须同时设为主键')

  const renameMap = new Map()
  for (const column of kept) {
    if (column.existed && column.name.trim() !== column.originalName) {
      renameMap.set(column.originalName, column.name.trim())
    }
  }

  const operations: any = {}

  const addColumns: any[] = []
  kept.forEach((column, index) => {
    if (column.existed) return
    const definition = buildDesignColumnPayload(column)
    if (index > 0) {
      definition.after = kept[index - 1].name.trim()
    } else {
      definition.first = true
    }
    addColumns.push(definition)
  })
  if (addColumns.length) operations.addColumns = addColumns

  const renameColumns: any[] = []
  const modifyColumns: any[] = []
  for (const column of kept) {
    if (!column.existed) continue
    if (column.name.trim() !== column.originalName) {
      renameColumns.push({ ...buildDesignColumnPayload(column), name: column.originalName, to: column.name.trim() })
    } else if (designColumnChanged(column)) {
      modifyColumns.push(buildDesignColumnPayload(column))
    }
  }
  if (renameColumns.length) operations.renameColumns = renameColumns
  if (modifyColumns.length) operations.modifyColumns = modifyColumns

  const dropColumns = draft.columns
    .filter((column) => column.existed && column.deleted)
    .map((column) => column.originalName)
  if (dropColumns.length) operations.dropColumns = dropColumns

  const currentKeys = meta.primaryKeys || []
  const selectedOldKeys = kept
    .filter((column) => column.existed && column.primaryKey)
    .map((column) => column.originalName)
  const keysUnchanged =
    selectedOldKeys.length === currentKeys.length && selectedOldKeys.every((name, index) => currentKeys[index] === name)
  if (!keysUnchanged) {
    operations.primaryKeys = kept
      .filter((column) => column.existed && column.primaryKey)
      .map((column) => column.name.trim())
  }

  const columnNames = new Set(designColumnNames(draft))
  const dropIndexes: any[] = []
  const addIndexes: any[] = []
  for (const indexItem of draft.indexes) {
    const columns = renameMappedColumns(indexItem.columns, renameMap)
    if (indexItem.deleted) {
      if (indexItem.existed) dropIndexes.push(indexItem.originalName)
      continue
    }
    if (!columns.length) {
      if (indexItem.existed) throw new TableDesignError('索引 {p0} 缺少字段', { p0: indexItem.originalName })
      continue
    }
    const invalid = columns.filter((column) => !columnNames.has(column))
    if (invalid.length) throw new TableDesignError('索引字段不存在: {p0}', { p0: invalid.join(', ') })
    if (indexItem.existed) {
      const mappedOriginal = renameMappedColumns(indexItem.originalColumns, renameMap)
      const changed =
        indexItem.name.trim() !== indexItem.originalName ||
        Boolean(indexItem.unique) !== Boolean(indexItem.originalUnique) ||
        columns.join(',') !== mappedOriginal.join(',')
      if (!changed) continue
      dropIndexes.push(indexItem.originalName)
    }
    addIndexes.push({
      name: indexItem.name.trim(),
      unique: Boolean(indexItem.unique),
      columns
    })
  }
  if (dropIndexes.length) operations.dropIndexes = dropIndexes
  if (addIndexes.length) operations.addIndexes = addIndexes

  const dropForeignKeys = draft.foreignKeys.filter((foreignKey) => foreignKey.drop).map((foreignKey) => foreignKey.name)
  if (dropForeignKeys.length) operations.dropForeignKeys = dropForeignKeys

  const addForeignKeys: any[] = []
  for (const foreignKey of draft.newForeignKeys) {
    const column = foreignKey.column.trim()
    const refTableText = foreignKey.refTable.trim()
    const refColumns = foreignKey.refColumns
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
    if (!column && !refTableText && !refColumns.length) continue
    if (!column) throw new TableDesignError('外键需要选择本表字段')
    if (!columnNames.has(column)) throw new TableDesignError('外键字段不存在: {p0}', { p0: column })
    if (!refTableText) throw new TableDesignError('外键需要填写引用表')
    if (!refColumns.length) throw new TableDesignError('外键需要填写引用字段')
    const [refSchema, refTable] = refTableText.includes('.')
      ? refTableText.split(/\.(.*)/s)
      : [postgres ? '' : database, refTableText]
    addForeignKeys.push({
      name: foreignKey.name.trim(),
      columns: [column],
      refSchema,
      refTable,
      refColumns,
      onDelete: foreignKey.onDelete,
      onUpdate: foreignKey.onUpdate
    })
  }
  if (addForeignKeys.length) operations.addForeignKeys = addForeignKeys

  const comment = draft.comment.trim()
  if (comment !== String(draft.originalComment || '').trim()) {
    operations.tableComment = comment
  }
  if (!postgres && draft.charset !== draft.originalCharset) {
    operations.charset = draft.charset
  }

  if (!Object.keys(operations).length) {
    throw new TableDesignError('没有检测到结构变更')
  }
  return operations
}

export function createCreateTableColumn(overrides: any = {}) {
  return {
    name: '',
    type: 'VARCHAR(255)',
    primaryKey: false,
    autoIncrement: false,
    nullable: true,
    defaultValue: '',
    comment: '',
    ...overrides
  }
}

export function createCreateTableForm() {
  return {
    tableName: '',
    comment: '',
    charset: 'utf8mb4',
    columns: [
      createCreateTableColumn({
        name: 'id',
        type: 'BIGINT',
        primaryKey: true,
        autoIncrement: true,
        nullable: false
      })
    ],
    indexes: []
  }
}

export function buildCreateTablePayload(form: any = {}) {
  const columns = (form.columns || []).map((column) => ({
    name: String(column.name || '').trim(),
    type: String(column.type || '').trim(),
    nullable: column.primaryKey ? false : Boolean(column.nullable),
    primaryKey: Boolean(column.primaryKey),
    autoIncrement: Boolean(column.autoIncrement),
    defaultValue: column.defaultValue === '' || column.defaultValue === undefined ? undefined : column.defaultValue,
    comment: String(column.comment || '').trim()
  }))
  const indexes = (form.indexes || [])
    .map((index) => ({
      name: String(index.name || '').trim(),
      columns: String(index.columns || '')
        .split(',')
        .map((column) => column.trim())
        .filter(Boolean),
      unique: Boolean(index.unique)
    }))
    .filter((index) => index.columns.length)
  return {
    tableName: String(form.tableName || '').trim(),
    comment: String(form.comment || '').trim(),
    charset: form.charset,
    columns,
    indexes
  }
}

export function validateCreateTablePayload(payload: any = {}) {
  if (!payload.tableName) throw new TableDesignError('请填写表名')
  if (!payload.columns.length) throw new TableDesignError('至少需要一个字段')
  if (payload.columns.some((column) => !column.name)) throw new TableDesignError('字段名不能为空')
  if (payload.columns.some((column) => !column.type)) throw new TableDesignError('字段类型不能为空')
}
