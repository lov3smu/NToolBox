// 打开表的查询字段：全字段（无懒加载二进制列）时用 SELECT *，否则显式列出字段
export function isLazyColumn(engine, column) {
  const type = String(column?.dataType || '').toLowerCase()
  if (engine === 'postgres') return type === 'bytea'
  if (engine === 'sqlite') return /blob/.test(type)
  return false
}

export function lazyLengthExpression(engine, quotedColumn) {
  if (engine === 'postgres') return `octet_length(${quotedColumn})`
  return `length(${quotedColumn})`
}

export function buildTableSelect(engine, dialect, columns) {
  const lazyColumns = columns.filter((column) => isLazyColumn(engine, column)).map((column) => column.name)
  const lazyColumnSet = new Set(lazyColumns)
  if (!lazyColumns.length) {
    return { lazyColumns, selectClause: '*' }
  }
  const selectClause = columns
    .map((column) => {
      const quoted = dialect.quote(column.name)
      return lazyColumnSet.has(column.name) ? `${lazyLengthExpression(engine, quoted)} AS ${quoted}` : quoted
    })
    .join(', ')
  return { lazyColumns, selectClause }
}
