export const CLIPBOARD_HISTORY_VERSION = 1
export const MAX_CLIPBOARD_ENTRIES = 120
export const MAX_CLIPBOARD_IMAGE_BYTES = 64 * 1024 * 1024

function isValidEntry(entry) {
  if (!entry || typeof entry !== 'object') return false
  if (typeof entry.id !== 'string' || !entry.id) return false
  if (typeof entry.fingerprint !== 'string' || !entry.fingerprint) return false
  if (typeof entry.createdAt !== 'number' || typeof entry.updatedAt !== 'number') return false
  if (entry.type === 'text') return typeof entry.text === 'string' && entry.text.length > 0
  if (entry.type === 'image') {
    if (typeof entry.imagePath === 'string' && entry.imagePath) return true
    return typeof entry.image === 'string' && entry.image.startsWith('data:image/')
  }
  return false
}

export function trimHistory(entries, maxEntries = MAX_CLIPBOARD_ENTRIES, maxImageBytes = MAX_CLIPBOARD_IMAGE_BYTES) {
  if (entries.length <= maxEntries) return trimImages(entries, maxImageBytes)

  const pinnedCount = entries.filter((entry) => entry.pinned).length
  let remaining = maxEntries - pinnedCount
  if (remaining >= entries.length - pinnedCount) return trimImages(entries, maxImageBytes)

  const result: any[] = []
  for (const entry of entries) {
    if (entry.pinned) {
      result.push(entry)
      continue
    }
    if (remaining > 0) {
      result.push(entry)
      remaining -= 1
    }
  }
  return trimImages(result, maxImageBytes)
}

function imageBytes(entry) {
  const stored = Number(entry?.imageBytes)
  if (Number.isFinite(stored) && stored > 0) return stored
  return typeof entry?.image === 'string' ? Math.floor((entry.image.length * 3) / 4) : 0
}

// 置顶图片始终保留；其余图片按新旧顺序累计，超出总容量预算的旧图片会被丢弃
function trimImages(entries, maxImageBytes) {
  const pinnedBytes = entries.reduce(
    (total, entry) => (entry.pinned && entry.type === 'image' ? total + imageBytes(entry) : total),
    0
  )
  if (pinnedBytes > maxImageBytes) return entries
  let total = pinnedBytes
  let dropped = false
  const result = entries.filter((entry) => {
    if (entry.type !== 'image' || entry.pinned) return true
    const bytes = imageBytes(entry)
    if (total + bytes > maxImageBytes) {
      dropped = true
      return false
    }
    total += bytes
    return true
  })
  return dropped ? result : entries
}

export function mergeHistoryEntry(entries, entry, maxEntries = MAX_CLIPBOARD_ENTRIES) {
  const index = entries.findIndex((item) => item.fingerprint === entry.fingerprint)
  if (index === -1) return trimHistory([entry, ...entries], maxEntries)

  const existing = entries[index]
  const next = entries.filter((_item, itemIndex) => itemIndex !== index)
  next.unshift({ ...existing, updatedAt: entry.updatedAt })
  return trimHistory(next, maxEntries)
}

export function normalizeStoredHistory(raw, maxEntries = MAX_CLIPBOARD_ENTRIES) {
  const source = Array.isArray(raw) ? { entries: raw, paused: false } : raw || {}
  const seen = new Set<any>()
  const entries: any[] = []

  for (const entry of Array.isArray(source.entries) ? source.entries : []) {
    if (!isValidEntry(entry)) continue
    if (seen.has(entry.fingerprint)) continue
    seen.add(entry.fingerprint)
    entries.push({
      id: entry.id,
      type: entry.type,
      ...(entry.type === 'text'
        ? { text: entry.text }
        : {
            ...(typeof entry.imagePath === 'string' && entry.imagePath ? { imagePath: entry.imagePath } : {}),
            ...(typeof entry.thumbnail === 'string' && entry.thumbnail.startsWith('data:image/')
              ? { thumbnail: entry.thumbnail }
              : {}),
            ...(Number.isFinite(Number(entry.imageBytes)) ? { imageBytes: Number(entry.imageBytes) } : {}),
            ...(typeof entry.image === 'string' && !(typeof entry.imagePath === 'string' && entry.imagePath)
              ? { image: entry.image }
              : {})
          }),
      fingerprint: entry.fingerprint,
      pinned: entry.pinned === true,
      createdAt: entry.createdAt,
      updatedAt: entry.updatedAt
    })
  }

  return {
    entries: trimHistory(
      entries.sort((a, b) => b.updatedAt - a.updatedAt),
      maxEntries
    ),
    paused: source.paused === true
  }
}
