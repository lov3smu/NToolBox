import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, it, expect, vi } from 'vitest'
import fileOps from './handler'
import { isPathWithinBase } from '../../../utils/sanitize'
import { createFileMap, syncFileMap } from '../../../services/agent/fileMap'

const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ntoolbox-file-ops-'))
const outsideDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ntoolbox-file-ops-outside-'))
const context = {
  config: { sql_generator: { base_path: baseDir } },
  getConfig: () => ({ sql_generator: { base_path: baseDir } }),
  isPathWithinBase,
  log: { debug: vi.fn(), warn: vi.fn(), error: vi.fn() }
}

function run(params): any {
  return fileOps({ action: 'list', ...params }, context)
}

beforeAll(() => {
  fs.writeFileSync(path.join(outsideDir, 'secret.txt'), 'outside')
})

afterAll(() => {
  fs.rmSync(baseDir, { recursive: true, force: true })
  fs.rmSync(outsideDir, { recursive: true, force: true })
})

describe('file-ops path guard', () => {
  it('rejects relative and absolute paths outside base_path', async () => {
    const relative = await run({ action: 'read', path: '../escape.txt' })
    expect(relative.success).toBe(false)
    expect(relative.error).toContain('超出允许范围')

    const absolute = await run({ action: 'read', path: path.join(outsideDir, 'secret.txt') })
    expect(absolute.success).toBe(false)
    expect(absolute.error).toContain('超出允许范围')
  })

  it('rejects missing base_path', async () => {
    const result: any = await fileOps({ action: 'list' }, { ...context, config: {}, getConfig: () => ({}) })
    expect(result.success).toBe(false)
    expect(result.error).toContain('base_path')
  })

  it.skipIf(process.platform === 'win32')('rejects symlinks that escape base_path', async () => {
    const linkPath = path.join(baseDir, 'escape-link')
    fs.symlinkSync(path.join(outsideDir, 'secret.txt'), linkPath)

    const result: any = await run({ action: 'read', path: 'escape-link' })
    expect(result.success).toBe(false)
    expect(result.error).toContain('超出允许范围')
  })
})

describe('file-ops write and read', () => {
  it('creates parent directories and reads the file back', async () => {
    const write = await run({
      action: 'write',
      path: 'nested/report.md',
      content: '# 报告\n内容',
      create_dirs: true
    })
    expect(write.success).toBe(true)
    expect(write.metadata.path).toBe(path.join('nested', 'report.md'))

    const read = await run({ action: 'read', path: 'nested/report.md' })
    expect(read.success).toBe(true)
    expect(read.content).toBe('# 报告\n内容')
    expect(read.metadata.lines).toBe(2)
  })

  it('overwrites existing files by default and honors explicit overwrite=false', async () => {
    const append = await run({ action: 'append', path: 'nested/report.md', content: '\n追加' })
    expect(append.success).toBe(true)

    const blocked = await run({ action: 'write', path: 'nested/report.md', content: '覆盖', overwrite: false })
    expect(blocked.success).toBe(false)
    expect(blocked.error).toContain('overwrite=false')

    const overwritten = await run({ action: 'write', path: 'nested/report.md', content: '覆盖' })
    expect(overwritten.success).toBe(true)

    const read = await run({ action: 'read', path: 'nested/report.md' })
    expect(read.content).toBe('覆盖')
  })

  it('edits with a unique match and reports duplicate or missing matches', async () => {
    fs.writeFileSync(path.join(baseDir, 'edit-me.txt'), 'const timeout = 5000\nconst retry = 2\n')

    const edited = await run({
      action: 'edit',
      path: 'edit-me.txt',
      old_string: 'const timeout = 5000',
      new_string: 'const timeout = 10000'
    })
    expect(edited.success).toBe(true)
    expect(edited.metadata.replacements).toBe(1)
    expect(fs.readFileSync(path.join(baseDir, 'edit-me.txt'), 'utf8')).toContain('const timeout = 10000')

    const missing = await run({ action: 'edit', path: 'edit-me.txt', old_string: 'not there', new_string: 'x' })
    expect(missing.success).toBe(false)
    expect(missing.error).toContain('未找到')

    fs.writeFileSync(path.join(baseDir, 'edit-me.txt'), 'same\nsame\n')
    const duplicated = await run({ action: 'edit', path: 'edit-me.txt', old_string: 'same', new_string: 'next' })
    expect(duplicated.success).toBe(false)
    expect(duplicated.error).toContain('匹配 2 处')

    const replacedAll = await run({
      action: 'edit',
      path: 'edit-me.txt',
      old_string: 'same',
      new_string: 'next',
      replace_all: true
    })
    expect(replacedAll.success).toBe(true)
    expect(replacedAll.metadata.replacements).toBe(2)
  })

  it('previews edits as a diff in dry-run mode without writing', async () => {
    fs.writeFileSync(path.join(baseDir, 'preview.txt'), 'alpha\nbeta\n')
    const preview = await fileOps(
      { action: 'edit', path: 'preview.txt', old_string: 'beta', new_string: 'gamma' },
      { ...context, dryRun: true }
    )
    expect(preview.success).toBe(true)
    expect(preview.preview.kind).toBe('diff')
    expect(preview.preview.added).toBe(1)
    expect(preview.preview.removed).toBe(1)
    expect(fs.readFileSync(path.join(baseDir, 'preview.txt'), 'utf8')).toBe('alpha\nbeta\n')
  })

  it('reads a line window and hints the next offset', async () => {
    const lines = Array.from({ length: 10 }, (_, index) => `L${index + 1}`)
    fs.writeFileSync(path.join(baseDir, 'window.txt'), lines.join('\n'))

    const first = await run({ action: 'read', path: 'window.txt', offset: 2, max_lines: 3 })
    expect(first.success).toBe(true)
    expect(first.content.split('\n')[0]).toBe('L3')
    expect(first.content).toContain('L5')
    expect(first.metadata.offset).toBe(2)
    expect(first.metadata.endLine).toBe(5)
    expect(first.metadata.totalLines).toBe(10)
    expect(first.metadata.truncated).toBe(true)
    expect(first.content).toContain('offset=5')

    const tail = await run({ action: 'read', path: 'window.txt', offset: 8 })
    expect(tail.success).toBe(true)
    expect(tail.content.split('\n')[0]).toBe('L9')
    expect(tail.metadata.truncated).toBe(false)
  })

  it('rejects binary files and truncates oversized reads', async () => {
    fs.writeFileSync(path.join(baseDir, 'binary.bin'), Buffer.from([0, 1, 2, 3]))
    const binary = await run({ action: 'read', path: 'binary.bin' })
    expect(binary.success).toBe(false)
    expect(binary.error).toContain('二进制')

    fs.writeFileSync(path.join(baseDir, 'large.txt'), 'x'.repeat(2048))
    const large = await run({ action: 'read', path: 'large.txt', max_bytes: 1024 })
    expect(large.success).toBe(true)
    expect(large.metadata.truncated).toBe(true)
    expect(large.metadata.size).toBe(2048)
    expect(large.metadata.returnedBytes).toBe(1024)
    expect(large.content.startsWith('x'.repeat(1024))).toBe(true)
    expect(large.content).toContain('内容已截断')
  })
})

describe('file-ops batch read', () => {
  it('reads multiple files in one call', async () => {
    await run({ action: 'write', path: 'batch/a.txt', content: 'AAA', create_dirs: true })
    await run({ action: 'write', path: 'batch/b.txt', content: 'BBB', create_dirs: true })

    const result: any = await run({ action: 'read', paths: ['batch/a.txt', 'batch/b.txt'] })
    expect(result.success).toBe(true)
    expect(result.metadata.requested).toBe(2)
    expect(result.metadata.files.map((item) => item.path)).toEqual([
      path.join('batch', 'a.txt'),
      path.join('batch', 'b.txt')
    ])
    expect(result.content).toContain(`===== ${path.join('batch', 'a.txt')}`)
    expect(result.content).toContain('AAA')
    expect(result.content).toContain('BBB')
  })

  it('keeps readable files when some entries fail', async () => {
    await run({ action: 'write', path: 'batch/ok.txt', content: 'ok', create_dirs: true })
    fs.writeFileSync(path.join(baseDir, 'batch/binary.bin'), Buffer.from([0, 1, 2]))

    const result: any = await run({
      action: 'read',
      paths: ['batch/ok.txt', 'batch/missing.txt', '../escape.txt', 'batch/binary.bin']
    })
    expect(result.success).toBe(true)
    expect(result.metadata.files).toHaveLength(1)
    expect(result.metadata.failed).toHaveLength(3)
    expect(result.content).toContain('ok')
    expect(result.content).toContain('未读取')
    expect(result.content).not.toContain('outside')
  })

  it('rejects empty and oversized batches', async () => {
    const empty = await run({ action: 'read', paths: [] })
    expect(empty.success).toBe(false)
    expect(empty.error).toContain('不能为空')

    const tooMany = await run({ action: 'read', paths: Array.from({ length: 11 }, (_, i) => `f${i}.txt`) })
    expect(tooMany.success).toBe(false)
    expect(tooMany.error).toContain('最多')
  })
})

describe('file-ops directory operations', () => {
  it('lists directories first and reports the total', async () => {
    const result: any = await run({ action: 'list', path: '.' })
    expect(result.success).toBe(true)
    expect(result.metadata.total).toBeGreaterThan(0)
    expect(result.content).toContain('[目录] nested/')

    const limited = await run({ action: 'list', path: '.', limit: 1 })
    expect(limited.metadata.returned).toBe(1)
    expect(limited.metadata.truncated).toBe(true)
  })

  it('creates directories and copies files and directories', async () => {
    const mkdir = await run({ action: 'mkdir', path: 'copies' })
    expect(mkdir.success).toBe(true)
    expect(mkdir.metadata.created).toBe(true)

    const copyFile = await run({ action: 'copy', path: 'nested/report.md', destination: 'copies/report.md' })
    expect(copyFile.success).toBe(true)
    expect(fs.readFileSync(path.join(baseDir, 'copies/report.md'), 'utf8')).toBe('覆盖')

    const copyDirWithoutRecursive = await run({ action: 'copy', path: 'nested', destination: 'copies/nested' })
    expect(copyDirWithoutRecursive.success).toBe(false)
    expect(copyDirWithoutRecursive.error).toContain('recursive=true')

    const copyDir = await run({
      action: 'copy',
      path: 'nested',
      destination: 'copies/nested',
      recursive: true
    })
    expect(copyDir.success).toBe(true)
    expect(fs.existsSync(path.join(baseDir, 'copies/nested/report.md'))).toBe(true)
  })

  it('refuses to copy or move a directory into itself', async () => {
    const copy = await run({ action: 'copy', path: 'nested', destination: 'nested/inner', recursive: true })
    expect(copy.success).toBe(false)

    const move = await run({ action: 'move', path: 'nested', destination: 'nested/inner' })
    expect(move.success).toBe(false)
  })

  it('moves files and respects overwrite protection', async () => {
    const blocked = await run({ action: 'move', path: 'copies/report.md', destination: 'nested/report.md' })
    expect(blocked.success).toBe(false)
    expect(blocked.error).toContain('目标已存在')

    const moved = await run({
      action: 'move',
      path: 'copies/report.md',
      destination: 'nested/moved.md'
    })
    expect(moved.success).toBe(true)
    expect(fs.existsSync(path.join(baseDir, 'copies/report.md'))).toBe(false)
    expect(fs.existsSync(path.join(baseDir, 'nested/moved.md'))).toBe(true)
  })

  it('requires confirmation for deletes and protects the base directory', async () => {
    const unconfirmed = await run({ action: 'delete', path: 'nested/moved.md' })
    expect(unconfirmed.success).toBe(false)
    expect(unconfirmed.error).toContain('confirm=true')

    const dirWithoutRecursive = await run({ action: 'delete', path: 'copies/nested', confirm: true })
    expect(dirWithoutRecursive.success).toBe(false)
    expect(dirWithoutRecursive.error).toContain('recursive=true')

    const root = await run({ action: 'delete', path: '.', confirm: true, recursive: true })
    expect(root.success).toBe(false)
    expect(root.error).toContain('根目录')

    const deleted = await run({ action: 'delete', path: 'nested/moved.md', confirm: true })
    expect(deleted.success).toBe(true)
    expect(fs.existsSync(path.join(baseDir, 'nested/moved.md'))).toBe(false)
  })

  it('returns file attributes', async () => {
    const result: any = await run({ action: 'stat', path: 'nested/report.md' })
    expect(result.success).toBe(true)
    expect(result.metadata.type).toBe('file')
    expect(result.metadata.size).toBeGreaterThan(0)
    expect(result.content).toContain('路径：')
  })
})

describe('file-ops file map', () => {
  it('lists files read in this session and drops entries changed afterwards', async () => {
    const fileMap = createFileMap()
    const session = { ...context, fileMap }

    const read = await fileOps({ action: 'read', path: 'nested/report.md' }, session)
    syncFileMap(fileMap, read)

    const map = await fileOps({ action: 'map' }, session)
    expect(map.success).toBe(true)
    expect(map.metadata.total).toBe(1)
    expect(map.content).toContain(path.join('nested', 'report.md'))
    expect(map.content).toContain('行')

    const write = await fileOps({ action: 'write', path: 'nested/report.md', content: 'changed' }, session)
    syncFileMap(fileMap, write)

    const after = await fileOps({ action: 'map' }, session)
    expect(after.metadata.total).toBe(0)
    expect(after.content).toContain('尚未读取')
  })

  it('reports an empty map when no session map is available', async () => {
    const result: any = await fileOps({ action: 'map' }, context)
    expect(result.success).toBe(true)
    expect(result.metadata.total).toBe(0)
  })
})

describe('file-ops search', () => {
  it('finds files by name and by content', async () => {
    fs.writeFileSync(path.join(baseDir, 'schema.sql'), 'CREATE TABLE users (id int);')
    fs.writeFileSync(path.join(baseDir, 'notes.txt'), 'contains CREATE TABLE marker')

    const byName = await run({ action: 'search', path: '.', pattern: 'schema' })
    expect(byName.success).toBe(true)
    expect(byName.metadata.matches.some((item) => item.name === 'schema.sql')).toBe(true)

    const byContent = await run({
      action: 'search',
      path: '.',
      pattern: 'unlikely-name',
      content_match: 'create table'
    })
    expect(byContent.success).toBe(true)
    expect(byContent.metadata.matches.map((item) => item.name).sort()).toEqual(['notes.txt', 'schema.sql'])

    const schemaMatch = byContent.metadata.matches.find((item) => item.name === 'schema.sql')
    expect(schemaMatch.hits[0].line).toBe(1)
    expect(schemaMatch.hits[0].snippet).toContain('CREATE TABLE')
    expect(byContent.content).toContain('schema.sql:1')
  })

  it('supports content-only search when pattern is omitted', async () => {
    fs.writeFileSync(path.join(baseDir, 'content-only.md'), 'unique needle inside this file')
    fs.writeFileSync(path.join(baseDir, 'unrelated.md'), 'nothing to see')

    const result = await run({ action: 'search', path: '.', content_match: 'unique needle' })
    expect(result.success).toBe(true)
    expect(result.metadata.pattern).toBe('')
    expect(result.metadata.content_match).toBe('unique needle')
    expect(result.metadata.matches.map((item) => item.name)).toEqual(['content-only.md'])
    expect(result.content).toContain('搜索 内容 "unique needle"')
    expect(result.content).toContain('content-only.md:1')
  })

  it('requires pattern or content_match and a directory', async () => {
    expect((await run({ action: 'search', path: '.' })).success).toBe(false)
    expect((await run({ action: 'search', path: '.', pattern: '   ' })).success).toBe(false)
    expect((await run({ action: 'search', path: '.', content_match: '  ' })).success).toBe(false)
    expect((await run({ action: 'search', path: 'nested/report.md', pattern: 'x' })).success).toBe(false)
  })
})
