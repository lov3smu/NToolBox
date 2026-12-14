import { describe, expect, it } from 'vitest'
import { firstNonEmptyLine, normalizeMultilineText } from './text'

describe('text helpers', () => {
  it('normalizes CRLF and truncates to max length', () => {
    expect(normalizeMultilineText('a\r\nb\rc')).toBe('a\nb\rc')
    expect(normalizeMultilineText('abcdef', 3)).toBe('abc')
    expect(normalizeMultilineText(null)).toBe('')
    expect(normalizeMultilineText(123)).toBe('')
  })

  it('returns the first non-empty trimmed line', () => {
    expect(firstNonEmptyLine('\n  hello  \nworld')).toBe('hello')
    expect(firstNonEmptyLine('   \n\t')).toBe('')
    expect(firstNonEmptyLine(undefined)).toBe('')
  })
})
