import { normalizeWorkOutputSearch } from '../../shared/workOutputs'
import {
  getWorkOutput as getStoredWorkOutput,
  listWorkOutputs as listStoredWorkOutputs,
  saveWorkOutput as saveStoredWorkOutput,
  searchWorkOutputs as searchStoredWorkOutputs
} from './sqlite/workOutputRepository'

function toSummary(output) {
  if (!output) return null
  const { content: _content, ...summary } = output
  return summary
}

export async function saveWorkOutput(record) {
  return saveStoredWorkOutput(record)
}

export async function listWorkOutputs(options: any = {}) {
  const result = await listStoredWorkOutputs(options)
  return { ...result, items: result.items.map(toSummary).filter(Boolean) }
}

export async function searchWorkOutputs(options: any = {}) {
  const { keyword, limit } = normalizeWorkOutputSearch(options)
  if (!keyword) return { items: [], total: 0 }
  const items = await searchStoredWorkOutputs(keyword, { limit, source: options?.source })
  return { items: items.map(toSummary).filter(Boolean), total: items.length }
}

export async function getWorkOutput(id) {
  return getStoredWorkOutput(id)
}
