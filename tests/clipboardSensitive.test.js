import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const fake = vi.hoisted(() => ({
  text: '',
  clipboard: {
    readText: () => fake.text,
    writeText: (value) => {
      fake.text = value
    },
    clear: () => {
      fake.text = ''
    }
  }
}))

vi.mock('electron', () => ({
  app: { getPath: () => '/tmp/ntoolbox-sensitive-clipboard' },
  clipboard: fake.clipboard,
  nativeImage: {
    createFromBuffer: () => ({ isEmpty: () => true }),
    createFromDataURL: () => ({ isEmpty: () => true })
  },
  BrowserWindow: { getAllWindows: () => [] }
}))

vi.mock('../src/main/utils/index.js', () => ({
  log: { info: () => {}, warn: () => {}, error: () => {} }
}))

import { writeSensitiveClipboardText } from '../src/main/services/clipboard.js'

describe('sensitive clipboard writes', () => {
  beforeEach(() => {
    fake.text = ''
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('writes the secret and clears it after 30 seconds', () => {
    expect(writeSensitiveClipboardText('vault-secret')).toBe(true)
    expect(fake.text).toBe('vault-secret')

    vi.advanceTimersByTime(30 * 1000)
    expect(fake.text).toBe('')
  })

  it('keeps newer clipboard content when the user copied something else', () => {
    writeSensitiveClipboardText('vault-secret')
    fake.text = 'unrelated text'

    vi.advanceTimersByTime(30 * 1000)
    expect(fake.text).toBe('unrelated text')
  })

  it('rejects empty or non-string values', () => {
    expect(writeSensitiveClipboardText('')).toBe(false)
    expect(writeSensitiveClipboardText(null)).toBe(false)
    expect(fake.text).toBe('')
  })
})
