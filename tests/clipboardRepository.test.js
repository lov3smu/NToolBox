import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ntb-clipboard-repo-'))
process.env.NTB_SQLITE_PATH = path.join(tempRoot, 'ntoolbox.db')

vi.mock('electron', () => ({
  app: { getPath: () => tempRoot }
}))

vi.mock('../src/main/utils/index.js', () => ({
  log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}))

let storage
let repository

beforeAll(async () => {
  storage = await import('../src/main/services/sqlite/index.js')
  repository = await import('../src/main/services/sqlite/clipboardRepository.js')
})

afterAll(async () => {
  await storage?.closeStorage()
  fs.rmSync(tempRoot, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 })
})

function baseEntry(overrides = {}) {
  return {
    id: 'entry-1',
    fingerprint: 'fp-1',
    pinned: false,
    createdAt: 1000,
    updatedAt: 1000,
    ...overrides
  }
}

describe('clipboard repository payload', () => {
  it('stores image file references and thumbnails instead of the full data URL', async () => {
    const fullImage = `data:image/png;base64,${'A'.repeat(4000)}`
    await repository.saveClipboardEntry(
      baseEntry({
        type: 'image',
        image: fullImage,
        imagePath: path.join(tempRoot, 'clipboard-images', 'entry-1.png'),
        thumbnail: 'data:image/png;base64,AAAA',
        imageBytes: 3000
      })
    )

    const db = await storage.getStorage()
    const row = await db.get('SELECT payload, size FROM clipboard_history WHERE id = ?', ['entry-1'])
    const payload = JSON.parse(row.payload)
    expect(payload.image).toBeUndefined()
    expect(payload.imagePath.endsWith('entry-1.png')).toBe(true)
    expect(payload.thumbnail).toBe('data:image/png;base64,AAAA')
    expect(payload.imageBytes).toBe(3000)
    expect(row.payload.includes('A'.repeat(4000))).toBe(false)
    expect(Number(row.size)).toBe(3000)

    const [entry] = await repository.loadClipboardEntries(10)
    expect(entry).toEqual(
      expect.objectContaining({
        type: 'image',
        imagePath: payload.imagePath,
        thumbnail: 'data:image/png;base64,AAAA',
        imageBytes: 3000
      })
    )
  })

  it('keeps text entries unchanged', async () => {
    await repository.saveClipboardEntry(baseEntry({ id: 'entry-2', fingerprint: 'fp-2', type: 'text', text: '你好' }))
    const [entry] = await repository.loadClipboardEntries(1)
    expect(entry.type).toBe('text')
    expect(entry.text).toBe('你好')
  })
})
