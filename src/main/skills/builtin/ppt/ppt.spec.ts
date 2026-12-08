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

describe('ppt skill', () => {
  it('generates a pptx with title and bullets', async () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'ntb-ppt-'))
    const result = await handler(
      {
        file_path: 'slides/demo.pptx',
        title: '产品介绍',
        subtitle: '2026',
        slides: [{ title: '背景', bullets: ['痛点', '目标'], notes: '重点讲目标' }]
      },
      { workspacePath: root, isPathWithinBase }
    )
    expect(result.success).toBe(true)
    const file = path.join(root, 'slides/demo.pptx')
    expect(fs.readFileSync(file).subarray(0, 2).toString()).toBe('PK')
    expect(result.metadata.files).toEqual(['slides/demo.pptx'])
  })
})
