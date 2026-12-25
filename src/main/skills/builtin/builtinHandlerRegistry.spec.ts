import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, it, expect, vi } from 'vitest'

vi.mock('electron', () => ({ app: { getPath: () => os.tmpdir() } }))
vi.mock('../../utils/index', () => ({
  log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}))

const { builtinHandlers, getBuiltinHandler } = await import('./registry')

const root = path.join(process.cwd(), 'src/main/skills/builtin')

describe('builtin handler registry', () => {
  it('registers a handler for every builtin skill that declares one', () => {
    const handlerDirs = fs
      .readdirSync(root, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .filter((entry) => JSON.parse(fs.readFileSync(path.join(root, entry.name, 'skill.json'), 'utf8')).handler)
      .map((entry) => entry.name)

    expect(handlerDirs.length).toBeGreaterThan(0)
    for (const dir of handlerDirs) {
      expect(typeof getBuiltinHandler(path.join(root, dir)), dir).toBe('function')
    }
    expect(Object.keys(builtinHandlers).sort()).toEqual(handlerDirs.sort())
  })

  it('loads an Office export handler on first execution', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ntb-builtin-office-'))
    try {
      const handler = getBuiltinHandler(path.join(root, 'word'))
      expect(typeof handler).toBe('function')
      const first = await handler(
        { file_path: 'report.docx', title: 'Lazy office', content: 'loaded on demand' },
        { workspacePath: dir }
      )
      expect(first.success).toBe(true)
      expect(fs.existsSync(path.join(dir, 'report.docx'))).toBe(true)

      const second = await handler({ file_path: 'second.docx', title: 'Second call' }, { workspacePath: dir })
      expect(second.success).toBe(true)
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})
