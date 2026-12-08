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

function workspace() {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'ntb-word-'))
  return { workspacePath: root, isPathWithinBase }
}

describe('word skill', () => {
  it('generates a docx inside the workspace', async () => {
    const context = workspace()
    const result = await handler(
      {
        file_path: 'reports/summary.docx',
        title: '周报',
        sections: [{ heading: '进展', paragraphs: ['完成了登录模块'], bullets: ['补充测试'] }]
      },
      context
    )
    expect(result.success).toBe(true)
    const file = path.join(root, 'reports/summary.docx')
    expect(fs.readFileSync(file).subarray(0, 2).toString()).toBe('PK')
    expect(result.metadata.files).toEqual(['reports/summary.docx'])
  })

  it('rejects paths outside the workspace', async () => {
    const context = workspace()
    const result = await handler({ file_path: '../escape.docx', title: 'x' }, context)
    expect(result.success).toBe(false)
  })
})
