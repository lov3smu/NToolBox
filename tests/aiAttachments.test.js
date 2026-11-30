import { describe, expect, it } from 'vitest'
import {
  ATTACHMENT_IMAGE_NOTE,
  modelSupportsImage,
  normalizeModelInputTypes,
  sanitizeAttachmentMessages
} from '../src/shared/aiAttachments.js'

const PNG = 'data:image/png;base64,AAAA'
const imagePart = (url = PNG) => ({ type: 'image_url', image_url: { url } })

describe('normalizeModelInputTypes', () => {
  it('treats missing or empty declarations as text only', () => {
    expect(normalizeModelInputTypes(undefined)).toEqual(['text'])
    expect(normalizeModelInputTypes(null)).toEqual(['text'])
    expect(normalizeModelInputTypes([])).toEqual(['text'])
    expect(normalizeModelInputTypes('image')).toEqual(['text'])
  })

  it('keeps image-only and mixed declarations, dropping unknown values', () => {
    expect(normalizeModelInputTypes(['image'])).toEqual(['image'])
    expect(normalizeModelInputTypes(['image', 'text', 'audio'])).toEqual(['image', 'text'])
    expect(normalizeModelInputTypes(['text', 'text'])).toEqual(['text'])
  })
})

describe('modelSupportsImage', () => {
  it('only reports image support when declared', () => {
    expect(modelSupportsImage({ inputTypes: ['text', 'image'] })).toBe(true)
    expect(modelSupportsImage({ inputTypes: ['text'] })).toBe(false)
    expect(modelSupportsImage({})).toBe(false)
    expect(modelSupportsImage(null)).toBe(false)
  })
})

describe('sanitizeAttachmentMessages', () => {
  it('leaves plain messages untouched', () => {
    const messages = [{ role: 'user', content: 'hello' }]
    const result = sanitizeAttachmentMessages(messages, { supportsImage: true })
    expect(result.removedImages).toBe(0)
    expect(result.messages[0]).toBe(messages[0])
  })

  it('keeps images for image-capable models within limits', () => {
    const messages = [{ role: 'user', content: [imagePart(), { type: 'text', text: '描述' }] }]
    const result = sanitizeAttachmentMessages(messages, { supportsImage: true, maxImages: 2, maxImageBytes: 1024 })
    expect(result.removedImages).toBe(0)
    expect(result.messages[0].content).toEqual([imagePart(), { type: 'text', text: '描述' }])
  })

  it('replaces images with a note when the model is text only', () => {
    const messages = [{ role: 'user', content: [imagePart(), { type: 'text', text: '描述' }] }]
    const result = sanitizeAttachmentMessages(messages, { supportsImage: false })
    expect(result.removedImages).toBe(1)
    expect(result.messages[0].content).toEqual([
      { type: 'text', text: ATTACHMENT_IMAGE_NOTE.unsupported },
      { type: 'text', text: '描述' }
    ])
    expect(messages[0].content[0]).toEqual(imagePart())
  })

  it('enforces count and size limits', () => {
    const overflow = [
      { role: 'user', content: [imagePart(), imagePart()] },
      { role: 'user', content: [imagePart('data:image/png;base64,AAAAAAAA')] }
    ]
    const countLimited = sanitizeAttachmentMessages(overflow, { supportsImage: true, maxImages: 1 })
    expect(countLimited.removedImages).toBe(2)

    const sizeLimited = sanitizeAttachmentMessages(overflow, { supportsImage: true, maxImageBytes: 1 })
    expect(sizeLimited.removedImages).toBe(3)
  })

  it('drops invalid payloads but allows remote image URLs', () => {
    const messages = [
      {
        role: 'user',
        content: [
          imagePart('data:image/bmp;base64,AAAA'),
          imagePart('https://example.com/a.png'),
          imagePart('not-a-url')
        ]
      }
    ]
    const result = sanitizeAttachmentMessages(messages, { supportsImage: true })
    expect(result.removedImages).toBe(2)
    expect(result.messages[0].content).toEqual([
      { type: 'text', text: ATTACHMENT_IMAGE_NOTE.invalid },
      imagePart('https://example.com/a.png'),
      { type: 'text', text: ATTACHMENT_IMAGE_NOTE.invalid }
    ])
  })

  it('keeps the role when every part was an image', () => {
    const result = sanitizeAttachmentMessages([{ role: 'user', content: [imagePart()] }], { supportsImage: false })
    expect(result.messages[0]).toEqual({
      role: 'user',
      content: [{ type: 'text', text: ATTACHMENT_IMAGE_NOTE.unsupported }]
    })
  })
})
