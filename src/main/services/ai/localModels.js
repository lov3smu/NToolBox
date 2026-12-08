import { netFetch } from '../network.js'

const LOCAL_TARGETS = [
  { type: 'ollama', name: 'Ollama', url: 'http://127.0.0.1:11434/v1/models' },
  { type: 'lmstudio', name: 'LM Studio', url: 'http://127.0.0.1:1234/v1/models' }
]

const PROBE_TIMEOUT = 2500

async function probe(target) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT)
  try {
    const response = await netFetch(target.url, { method: 'GET', signal: controller.signal })
    if (!response.ok) return { type: target.type, name: target.name, available: false, models: [] }
    const data = await response.json()
    const models = (Array.isArray(data?.data) ? data.data : [])
      .map((item) => String(item?.id || '').trim())
      .filter(Boolean)
    return { type: target.type, name: target.name, available: true, models }
  } catch {
    return { type: target.type, name: target.name, available: false, models: [] }
  } finally {
    clearTimeout(timer)
  }
}

export async function detectLocalModels() {
  const providers = await Promise.all(LOCAL_TARGETS.map(probe))
  return { success: true, providers }
}
