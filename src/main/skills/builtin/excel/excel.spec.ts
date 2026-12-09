import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import handler from './handler'
import { isPathWithinBase } from '../../../utils/sanitize'

let root = ''
afterEach(() => {
  if (root) fs.rmSync(root, { recursive: true, force: true })
  root = ''
})

describe('excel skill', () => {
  it('generates a multi-sheet xlsx', async () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'ntb-excel-'))
    const result = await handler(
      {
        file_path: 'data/report.xlsx',
        sheets: [
          { name: '汇总', columns: [{ header: '名称', key: 'name' }], rows: [{ name: 'A' }, { name: 'B' }] },
          {
            name: '明细',
            rows: [
              ['x', 1],
              ['y', 2]
            ]
          }
        ]
      },
      { workspacePath: root, isPathWithinBase }
    )
    expect(result.success).toBe(true)
    const file = path.join(root, 'data/report.xlsx')
    expect(fs.readFileSync(file).subarray(0, 2).toString()).toBe('PK')
    expect(result.metadata.files).toEqual(['data/report.xlsx'])
  })
})
