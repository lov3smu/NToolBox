import { describe, it, expect } from 'vitest'
import {
  createFileMap,
  describeFileMap,
  recordFileRead,
  recordFileWrite,
  syncFileMap
} from '../src/main/services/agent/fileMap.js'

const readMetadata = (path, extra = {}) => ({
  action: 'read',
  path,
  size: 100,
  totalLines: 5,
  truncated: false,
  ...extra
})

describe('fileMap', () => {
  it('records single and batch reads', () => {
    const map = createFileMap()
    recordFileRead(map, readMetadata('a.txt'))
    recordFileRead(map, {
      action: 'read',
      files: [readMetadata('b.txt', { totalLines: 9 }), readMetadata('c.txt', { truncated: true })]
    })
    const view = describeFileMap(map)
    expect(view.total).toBe(3)
    expect(view.entries.map((entry) => entry.path)).toEqual(['a.txt', 'b.txt', 'c.txt'])
    expect(view.entries[1].lines).toBe(9)
    expect(view.entries[2].truncated).toBe(true)
  })

  it('re-reading moves the file to the end without duplicating it', () => {
    const map = createFileMap()
    recordFileRead(map, readMetadata('a.txt'))
    recordFileRead(map, readMetadata('b.txt'))
    recordFileRead(map, readMetadata('a.txt', { truncated: true }))
    const view = describeFileMap(map)
    expect(view.total).toBe(2)
    expect(view.entries.map((entry) => entry.path)).toEqual(['b.txt', 'a.txt'])
    expect(view.entries[1].truncated).toBe(true)
  })

  it('invalidates entries on writes, moves and deletes', () => {
    const map = createFileMap()
    recordFileRead(map, readMetadata('a.txt'))
    recordFileRead(map, readMetadata('b.txt'))
    recordFileRead(map, readMetadata('c.txt'))

    recordFileWrite(map, { action: 'write', path: 'a.txt' })
    recordFileWrite(map, { action: 'move', path: 'b.txt', destination: 'c.txt' })
    expect(describeFileMap(map).total).toBe(0)
  })

  it('ignores failed results and read errors', () => {
    const map = createFileMap()
    syncFileMap(map, { success: false, metadata: readMetadata('a.txt') })
    syncFileMap(map, { success: true, metadata: { action: 'read', path: '' } })
    expect(describeFileMap(map).total).toBe(0)
  })

  it('keeps the map bounded and reports truncation', () => {
    const map = createFileMap()
    for (let index = 0; index < 70; index += 1) {
      recordFileRead(map, readMetadata(`file-${index}.txt`))
    }
    expect(describeFileMap(map, 5).total).toBe(60)
    expect(describeFileMap(map, 5).truncated).toBe(true)
    const full = describeFileMap(map, 60)
    expect(full.truncated).toBe(false)
    expect(full.entries[0].path).toBe('file-10.txt')
    expect(full.entries.at(-1).path).toBe('file-69.txt')
  })
})
