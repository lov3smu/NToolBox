import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ntb-md-documents-'))
const dataDir = path.join(tempRoot, 'data')
const docsRoot = path.join(tempRoot, 'docs')
const outsideDir = path.join(tempRoot, 'outside')

const dialogState = { openPaths: [] }

vi.mock('electron', () => ({
  dialog: {
    showOpenDialog: vi.fn(async () => ({
      canceled: dialogState.openPaths.length === 0,
      filePaths: [...dialogState.openPaths]
    })),
    showSaveDialog: vi.fn(async () => ({ canceled: true }))
  }
}))

vi.mock('../src/main/utils/index.js', () => ({
  log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}))

vi.mock('../src/main/utils/path.js', () => ({
  getDataDir: () => dataDir
}))

vi.mock('../src/main/services/i18n.js', () => ({
  t: (key) => key
}))

import {
  clearMarkdownRecents,
  listMarkdownRecents,
  openMarkdownDirectory,
  readMarkdownDirectory,
  readMarkdownDocument
} from '../src/main/services/markdownDocuments'

function writeFile(filePath, content = '# doc') {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  fs.writeFileSync(filePath, content, 'utf8')
}

beforeAll(() => {
  writeFile(path.join(docsRoot, 'README.md'), '# readme')
  writeFile(path.join(docsRoot, 'guide.txt'), 'guide')
  writeFile(path.join(docsRoot, 'notes', 'deep.md'), '# deep')
  writeFile(path.join(docsRoot, 'notes', 'nested', 'deeper.markdown'), '# deeper')
  writeFile(path.join(docsRoot, 'notes', 'image.png'))
  writeFile(path.join(docsRoot, '.hidden', 'secret.md'))
  writeFile(path.join(docsRoot, 'node_modules', 'pkg', 'index.md'))
  fs.mkdirSync(path.join(docsRoot, 'empty'), { recursive: true })
  writeFile(path.join(outsideDir, 'other.md'), '# other')
})

afterAll(() => {
  fs.rmSync(tempRoot, { recursive: true, force: true })
})

describe('markdown directory documents', () => {
  it('opens a directory and lists supported documents recursively', async () => {
    dialogState.openPaths = [docsRoot]
    const opened = await openMarkdownDirectory(null)
    expect(opened.canceled).toBe(false)
    expect(opened.success).toBe(true)
    expect(opened.path).toBe(docsRoot)
    expect(opened.folders.map((item) => item.path)).toEqual([docsRoot])

    const names = opened.tree.map((node) => node.name)
    expect(names.slice(0, 2)).toEqual(['empty', 'notes'])
    expect(names).toContain('README.md')
    expect(names).toContain('guide.txt')
    expect(names).not.toContain('node_modules')
    expect(names).not.toContain('.hidden')

    const notes = opened.tree.find((node) => node.name === 'notes')
    expect(notes.children.map((node) => node.name)).toEqual(['nested', 'deep.md'])
    const nested = notes.children.find((node) => node.name === 'nested')
    expect(nested.children.map((node) => node.name)).toEqual(['deeper.markdown'])

    const recents = await listMarkdownRecents()
    expect(recents.recents).toEqual([])
    expect(recents.folders).toHaveLength(1)
  })

  it('persists recent folders for restore and rejects unauthorized paths', async () => {
    const stored = JSON.parse(fs.readFileSync(path.join(dataDir, 'markdown-recents.json'), 'utf8'))
    expect(stored.recentFolders.map((item) => item.path)).toEqual([docsRoot])

    const listed = await readMarkdownDirectory(docsRoot)
    expect(listed.success).toBe(true)

    const inside = await readMarkdownDirectory(path.join(docsRoot, 'notes'))
    expect(inside.success).toBe(true)

    const denied = await readMarkdownDirectory(outsideDir)
    expect(denied.success).toBe(false)
    expect(denied.error).toBe('文件夹路径未授权，请重新选择')

    const notDirectory = await readMarkdownDirectory(path.join(docsRoot, 'README.md'))
    expect(notDirectory.success).toBe(false)
    expect(notDirectory.error).toBe('不是目录')
  })

  it('allows reading files inside an opened folder only', async () => {
    const inside = await readMarkdownDocument(path.join(docsRoot, 'notes', 'deep.md'))
    expect(inside.success).toBe(true)
    expect(inside.content).toBe('# deep')
    expect(inside.recents[0].path).toBe(path.join(docsRoot, 'notes', 'deep.md'))

    const denied = await readMarkdownDocument(path.join(outsideDir, 'other.md'))
    expect(denied.success).toBe(false)
    expect(denied.error).toBe('文件路径未授权，请重新选择')
  })

  it('keeps folders in the cancel result', async () => {
    dialogState.openPaths = []
    const result: any = await openMarkdownDirectory(null)
    expect(result.canceled).toBe(true)
    expect(result.folders.map((item) => item.path)).toEqual([docsRoot])
  })

  it('clears recent documents and folders while keeping the open workspace usable', async () => {
    const cleared = await clearMarkdownRecents()
    expect(cleared).toEqual({ success: true, recents: [], folders: [] })

    const recents = await listMarkdownRecents()
    expect(recents.recents).toEqual([])
    expect(recents.folders).toEqual([])

    const stored = JSON.parse(fs.readFileSync(path.join(dataDir, 'markdown-recents.json'), 'utf8'))
    expect(stored).toEqual({ recentDocuments: [], recentFolders: [] })

    const stillOpen = await readMarkdownDocument(path.join(docsRoot, 'README.md'))
    expect(stillOpen.success).toBe(true)

    const denied = await readMarkdownDocument(path.join(outsideDir, 'other.md'))
    expect(denied.success).toBe(false)
  })
})
