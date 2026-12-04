import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import { TABLE_SPECS } from '../src/main/services/sqlite/tableCatalog.js'

function readTableLabels() {
  const source = fs.readFileSync(
    new URL('../src/renderer/src/views/settings/panels/StoragePanel.vue', import.meta.url),
    'utf8'
  )
  const block = source.match(/const TABLE_LABELS = \{([\s\S]*?)\n\}/)
  if (!block) throw new Error('TABLE_LABELS not found')
  return new Set([...block[1].matchAll(/^\s*([a-z0-9_]+):/gm)].map((match) => match[1]))
}

describe('storage table labels', () => {
  it('labels every catalog table', () => {
    const labels = readTableLabels()
    const missing = TABLE_SPECS.map((spec) => spec.name).filter((name) => !labels.has(name))
    expect(missing).toEqual([])
  })
})
