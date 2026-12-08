const STORE_KEY = 'ntb_recent_actions'
const LIMIT = 8

function readStore() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORE_KEY) || '[]')
    if (!Array.isArray(parsed)) return []
    return parsed.filter((item) => item && typeof item.id === 'string' && item.id)
  } catch {
    return []
  }
}

export function getRecentActions() {
  return readStore()
}

export function addRecentAction(entry) {
  const id = typeof entry?.id === 'string' ? entry.id.trim() : ''
  if (!id) return
  const rest = readStore().filter((item) => item.id !== id)
  const next = [{ id, title: entry.title || '', subtitle: entry.subtitle || '', ts: Date.now() }, ...rest].slice(
    0,
    LIMIT
  )
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(next))
  } catch {
    // 存储不可用时仅丢失最近动作
  }
}
