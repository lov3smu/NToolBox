export const CLIPBOARD_HISTORY_MIN_ENTRIES = 50
export const CLIPBOARD_HISTORY_PRESET_LIMITS = Object.freeze([50, 120, 200, 300, 500, 1000, 2000, 5000])
// UI 预设的向后兼容导出；合法值不再局限于这些预设
export const CLIPBOARD_HISTORY_LIMITS = CLIPBOARD_HISTORY_PRESET_LIMITS
export const DEFAULT_CLIPBOARD_HISTORY_LIMIT = 120

export function isValidClipboardHistoryLimit(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= CLIPBOARD_HISTORY_MIN_ENTRIES
}

export function parseClipboardHistoryLimit(value: unknown): number | null {
  if (typeof value === 'number') return isValidClipboardHistoryLimit(value) ? value : null
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!/^[+-]?\d+$/.test(trimmed)) return null
  const parsed = Number(trimmed)
  return isValidClipboardHistoryLimit(parsed) ? parsed : null
}

export function normalizeClipboardHistoryLimit(value: unknown): number {
  return parseClipboardHistoryLimit(value) ?? DEFAULT_CLIPBOARD_HISTORY_LIMIT
}

export function normalizeClipboardHistoryConfig(raw: any = {}) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  const persist = typeof source.persist === 'boolean' ? source.persist : true
  const maxEntries = normalizeClipboardHistoryLimit(source.max_entries)
  return { persist, max_entries: maxEntries }
}
