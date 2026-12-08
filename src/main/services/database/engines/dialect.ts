// @ts-nocheck — TODO(types): 主进程历史动态边界，迁移期暂缓类型检查
import { normalizeDatabaseEngine } from '../../../../shared/databaseEngines'
import { convertQuestionMarksToDollar } from '../../../../shared/sqlPlaceholders'

function doubleQuoteIdentifier(value) {
  return `"${String(value).replace(/"/g, '""')}"`
}

function backtickIdentifier(value) {
  return `\`${String(value).replace(/`/g, '``')}\``
}

const DIALECTS = {
  mysql: {
    engine: 'mysql',
    quote: backtickIdentifier,
    castText: (column) => `CAST(${column} AS CHAR)`,
    nullSafeEquals: (column) => `${column} <=> ?`,
    likeOperator: 'LIKE',
    convertPlaceholders: (sql) => sql
  },
  postgres: {
    engine: 'postgres',
    quote: doubleQuoteIdentifier,
    castText: (column) => `CAST(${column} AS TEXT)`,
    nullSafeEquals: (column) => `${column} IS NOT DISTINCT FROM ?`,
    likeOperator: 'ILIKE',
    convertPlaceholders: convertQuestionMarksToDollar
  },
  sqlite: {
    engine: 'sqlite',
    quote: doubleQuoteIdentifier,
    castText: (column) => `CAST(${column} AS TEXT)`,
    nullSafeEquals: (column) => `${column} IS ?`,
    likeOperator: 'LIKE',
    convertPlaceholders: (sql) => sql
  }
}

// 通用 JDBC 方言：引号取自驱动的 identifierQuoteString，类型转换与比较使用 ANSI 语法
export function jdbcDialect(quoteString = '"') {
  const quote = String(quoteString || '"')
  return {
    engine: 'jdbc',
    quote: (value) =>
      `${quote}${String(value)
        .split(quote)
        .join(quote + quote)}${quote}`,
    castText: (column) => `CAST(${column} AS VARCHAR)`,
    nullSafeEquals: (column) => `${column} = ?`,
    likeOperator: 'LIKE',
    convertPlaceholders: (sql) => sql
  }
}

DIALECTS.jdbc = jdbcDialect('"')

export function getDialect(engine) {
  return DIALECTS[normalizeDatabaseEngine(engine)]
}

export function dialectOf(entry) {
  if (normalizeDatabaseEngine(entry?.engine) === 'jdbc') {
    return jdbcDialect(entry?.quoteString || '"')
  }
  return getDialect(entry?.engine)
}

export function qualifyTable(dialect, database, tableName) {
  if (!database) return dialect.quote(tableName)
  return `${dialect.quote(database)}.${dialect.quote(tableName)}`
}
