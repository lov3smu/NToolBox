export const TABLE_COUNT_CACHE_TTL = 15000
export const IMPORT_CHUNK_SIZE = 500
export const tableCountCache = new Map<any, any>()

export function chunkRows(rows) {
  const chunks: any[] = []
  for (let index = 0; index < rows.length; index += IMPORT_CHUNK_SIZE) {
    chunks.push(rows.slice(index, index + IMPORT_CHUNK_SIZE))
  }
  return chunks
}

export function rememberTableCount(key, total) {
  if (tableCountCache.size >= 200) tableCountCache.clear()
  tableCountCache.set(key, { total, expiresAt: Date.now() + TABLE_COUNT_CACHE_TTL })
}

export function invalidateTableCounts(name, database, tableName) {
  const prefix = `${name}|${database}|${tableName}|`
  for (const key of tableCountCache.keys()) {
    if (key.startsWith(prefix)) tableCountCache.delete(key)
  }
}
