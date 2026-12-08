const MAX_FILE_MAP_ENTRIES = 60
const MAX_FILE_MAP_LISTED = 40

const WRITE_ACTIONS = new Set(['write', 'append', 'edit', 'delete', 'move', 'copy', 'mkdir'])

export function createFileMap() {
  return { files: new Map<any, any>() }
}

function toEntry(path, data) {
  return {
    path,
    size: Number.isFinite(data.size) ? data.size : null,
    lines: Number.isFinite(data.totalLines) ? data.totalLines : null,
    truncated: Boolean(data.truncated),
    modified: typeof data.modified === 'string' ? data.modified : ''
  }
}

function trim(fileMap) {
  const files = fileMap?.files
  if (!(files instanceof Map)) return
  while (files.size > MAX_FILE_MAP_ENTRIES) {
    files.delete(files.keys().next().value)
  }
}

export function recordFileRead(fileMap, metadata) {
  if (!fileMap || !metadata || metadata.action !== 'read') return
  const files = Array.isArray(metadata.files) ? metadata.files : [metadata]
  for (const file of files) {
    if (!file || typeof file.path !== 'string' || !file.path) continue
    fileMap.files.delete(file.path)
    fileMap.files.set(file.path, toEntry(file.path, file))
  }
  trim(fileMap)
}

export function recordFileWrite(fileMap, metadata) {
  if (!fileMap || !metadata || !WRITE_ACTIONS.has(metadata.action)) return
  for (const key of new Set([metadata.path, metadata.destination])) {
    if (typeof key === 'string' && key) fileMap.files.delete(key)
  }
}

export function syncFileMap(fileMap, result) {
  if (!fileMap || !result?.success || !result.metadata) return
  if (result.metadata.action === 'read') recordFileRead(fileMap, result.metadata)
  else recordFileWrite(fileMap, result.metadata)
}

export function describeFileMap(fileMap, limit = MAX_FILE_MAP_LISTED) {
  const files = fileMap?.files
  const entries = files instanceof Map ? [...files.values()] : []
  const max = Math.max(1, Math.floor(Number(limit)) || MAX_FILE_MAP_LISTED)
  const shown = entries.slice(0, max)
  return { entries: shown, total: entries.length, truncated: entries.length > shown.length }
}
