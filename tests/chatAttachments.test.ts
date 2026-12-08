import { describe, expect, it } from 'vitest'
import { resolveAttachmentLimits, sanitizeSessionAttachments } from '../src/main/services/agent/chatAttachments'

const config = { ai: { attachments: { max_count: 2, max_image_mb: 1, max_text_kb: 1 } } }

function session(attachments) {
  return { id: 's', messages: [{ role: 'user', content: 'hi', attachments }] }
}

describe('sanitizeSessionAttachments', () => {
  it('未超出限制时原样返回', () => {
    const original = session([
      { id: 'a', kind: 'image', name: 'a.png', dataUrl: 'data:image/png;base64,AAAA' },
      { id: 'b', kind: 'file', name: 'b.txt', content: 'hello' }
    ])
    expect(sanitizeSessionAttachments(original, config)).toBe(original)
  })

  it('超限图片与文本内容省略内容并标记 omitted', () => {
    const limits = resolveAttachmentLimits(config)
    const original = session([
      { id: 'a', kind: 'image', name: 'big.png', dataUrl: 'x'.repeat(limits.maxImageChars + 1) },
      { id: 'b', kind: 'file', name: 'big.txt', content: 'y'.repeat(limits.maxTextChars + 1) }
    ])
    const cleaned = sanitizeSessionAttachments(original, config)
    expect(cleaned).not.toBe(original)
    const [image, file] = cleaned.messages[0].attachments
    expect(image).toMatchObject({ dataUrl: '', omitted: true })
    expect(file).toMatchObject({ content: '', omitted: true })
    expect(cleaned.messages[0].content).toBe('hi')
  })

  it('按配置裁剪附件数量，默认上限为 6', () => {
    const many = Array.from({ length: 3 }, (_, index) => ({
      id: `a${index}`,
      kind: 'file',
      name: `f${index}`,
      content: 'x'
    }))
    expect(sanitizeSessionAttachments(session(many), config).messages[0].attachments).toHaveLength(2)

    const defaults = Array.from({ length: 7 }, (_, index) => ({
      id: `d${index}`,
      kind: 'file',
      name: `d${index}`,
      content: 'x'
    }))
    const cleaned = sanitizeSessionAttachments(session(defaults), undefined)
    expect(cleaned.messages[0].attachments).toHaveLength(6)
  })

  it('跳过非法会话与消息', () => {
    expect(sanitizeSessionAttachments(null, config)).toBeNull()
    expect(sanitizeSessionAttachments({ messages: 'x' }, config)).toEqual({ messages: 'x' })
    const original = { id: 's', messages: [null, { role: 'user', content: 'plain' }] }
    expect(sanitizeSessionAttachments(original, config)).toBe(original)
  })
})
