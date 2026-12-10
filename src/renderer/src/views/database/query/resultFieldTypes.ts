// MySQL 协议字段类型号 → 类型名；JDBC 引擎直接上报字符串类型，其余引擎无法从字段反推
const MYSQL_FIELD_TYPE_NAMES: Record<number, string> = {
  0: 'DECIMAL',
  1: 'TINYINT',
  2: 'SMALLINT',
  3: 'INT',
  4: 'FLOAT',
  5: 'DOUBLE',
  6: 'NULL',
  7: 'TIMESTAMP',
  8: 'BIGINT',
  9: 'MEDIUMINT',
  10: 'DATE',
  11: 'TIME',
  12: 'DATETIME',
  13: 'YEAR',
  14: 'NEWDATE',
  15: 'VARCHAR',
  16: 'BIT',
  245: 'JSON',
  246: 'DECIMAL',
  247: 'ENUM',
  248: 'SET',
  249: 'TINY_BLOB',
  250: 'MEDIUM_BLOB',
  251: 'LONG_BLOB',
  252: 'BLOB',
  253: 'VAR_STRING',
  254: 'CHAR',
  255: 'GEOMETRY'
}

export function fieldTypeLabel(field, engine) {
  if (!field) return ''
  const columnType = field.columnType
  if (typeof columnType === 'string') return columnType.trim()
  if (engine !== 'mysql') return ''
  return MYSQL_FIELD_TYPE_NAMES[Number(columnType)] || ''
}
