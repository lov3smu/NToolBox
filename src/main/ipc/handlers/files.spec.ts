import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  config: {
    sql_generator: { base_path: '' },
    file_manager: { root_path: '' }
  }
}))

vi.mock('electron', () => ({
  clipboard: {},
  dialog: {},
  app: { isPackaged: false, getPath: vi.fn(() => '') },
  nativeImage: { createFromPath: vi.fn(() => ({ isEmpty: () => true })) }
}))
vi.mock('../../windows', () => ({ getMainWindow: vi.fn(), getSettingsWindow: vi.fn() }))
vi.mock('../../services/config', () => ({ getConfig: () => mocks.config }))

import { IPC_CHANNELS } from '../../../shared/ipc'
import { registerFileManagerHandlers } from './files'

const tempDirs: string[] = []
const handlers = new Map<string, (..._args: any[]) => any>()
registerFileManagerHandlers((channel, handler) => handlers.set(channel, handler))
const searchDirectory = handlers.get(IPC_CHANNELS.searchDirectory)!

function createRoot() {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ntb-files-search-')))
  tempDirs.push(root)
  mocks.config.sql_generator.base_path = root
  mocks.config.file_manager.root_path = root
  return root
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

describe('file manager searchDirectory', () => {
  it('finds matching files and directories recursively with metadata', async () => {
    const root = createRoot()
    fs.mkdirSync(path.join(root, 'nested'))
    fs.mkdirSync(path.join(root, 'alpha-dir'))
    fs.writeFileSync(path.join(root, 'alpha.txt'), 'hello')
    fs.writeFileSync(path.join(root, 'beta.txt'), 'ignored')
    fs.writeFileSync(path.join(root, 'nested', 'alpha-nested.txt'), 'nested')
    fs.writeFileSync(path.join(root, 'alpha-dir', 'child.txt'), 'child')

    const result = await searchDirectory(null, root, 'ALPHA', { scope: 'sql' })

    expect(result).toMatchObject({ success: true, truncated: false })
    const byPath = new Map(result.items.map((item) => [item.relativePath, item]))
    expect([...byPath.keys()].sort()).toEqual(
      ['alpha-dir', 'alpha.txt', path.join('nested', 'alpha-nested.txt')].sort()
    )
    expect(byPath.get('alpha.txt')).toMatchObject({
      name: 'alpha.txt',
      path: path.join(root, 'alpha.txt'),
      relativePath: 'alpha.txt',
      isDirectory: false,
      size: 5
    })
    expect(typeof byPath.get('alpha.txt').created).toBe('number')
    expect(typeof byPath.get('alpha.txt').modified).toBe('number')
    expect(byPath.get('alpha-dir')).toMatchObject({ name: 'alpha-dir', isDirectory: true, size: null })
    expect(byPath.get(path.join('nested', 'alpha-nested.txt'))).toMatchObject({
      name: 'alpha-nested.txt',
      isDirectory: false,
      size: 6
    })
  })

  it('computes requested directory size and omits entries whose metadata cannot be read', async () => {
    const root = createRoot()
    fs.mkdirSync(path.join(root, 'match-dir'))
    fs.writeFileSync(path.join(root, 'match-dir', 'child.txt'), 'abc')
    fs.symlinkSync('missing-target', path.join(root, 'match-broken'))

    const result = await searchDirectory(null, root, 'match', { scope: 'sql', withDirectorySize: true })

    expect(result).toMatchObject({ success: true, truncated: false })
    const byPath = new Map(result.items.map((item) => [item.relativePath, item]))
    expect([...byPath.keys()]).toEqual(['match-dir'])
    expect(byPath.get('match-dir')).toMatchObject({ isDirectory: true, size: 3 })
  })

  it('stops at 500 matches and reports truncation without duplicates', async () => {
    const root = createRoot()
    for (let index = 0; index < 501; index += 1) {
      fs.writeFileSync(path.join(root, `bulk-${String(index).padStart(3, '0')}.txt`), '')
    }

    const result = await searchDirectory(null, root, 'bulk', { scope: 'sql' })

    expect(result.success).toBe(true)
    expect(result.truncated).toBe(true)
    expect(result.items).toHaveLength(500)
    expect(new Set(result.items.map((item) => item.name)).size).toBe(500)
  })

  it('rejects roots outside the configured base path', async () => {
    createRoot()

    const result = await searchDirectory(null, path.join(os.tmpdir(), 'ntb-files-outside'), 'x', {
      scope: 'sql'
    })

    expect(result).toEqual({ success: false, error: '无权访问该目录' })
  })
})
