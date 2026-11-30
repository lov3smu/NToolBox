import { describe, expect, it } from 'vitest'
import { AI_ERROR_CATEGORIES, aiErrorHint, classifyAiError, isRetryableAiError } from '../src/shared/aiErrors.js'

describe('classifyAiError', () => {
  it('returns cancelled for cancelled requests', () => {
    expect(classifyAiError({ cancelled: true })).toBe('cancelled')
    expect(classifyAiError({ cancelled: true, status: 500 })).toBe('cancelled')
  })

  it('maps HTTP status codes', () => {
    expect(classifyAiError({ status: 401 })).toBe('auth')
    expect(classifyAiError({ status: 403 })).toBe('auth')
    expect(classifyAiError({ status: 402 })).toBe('quota')
    expect(classifyAiError({ status: 404 })).toBe('model_not_found')
    expect(classifyAiError({ status: 408 })).toBe('timeout')
    expect(classifyAiError({ status: 500 })).toBe('server')
    expect(classifyAiError({ status: 503 })).toBe('server')
  })

  it('distinguishes quota from rate limit on 429', () => {
    expect(classifyAiError({ status: 429 })).toBe('rate_limit')
    expect(classifyAiError({ status: 429, message: 'insufficient_quota' })).toBe('quota')
    expect(classifyAiError({ status: 429, message: '账户余额不足' })).toBe('quota')
  })

  it('maps network error codes', () => {
    expect(classifyAiError({ code: 'ETIMEDOUT' })).toBe('timeout')
    expect(classifyAiError({ code: 'ECONNREFUSED' })).toBe('network')
    expect(classifyAiError({ code: 'ENOTFOUND' })).toBe('network')
  })

  it('falls back to message rules', () => {
    expect(classifyAiError({ message: 'Incorrect API key provided' })).toBe('auth')
    expect(classifyAiError({ message: 'maximum context length exceeded' })).toBe('context_overflow')
    expect(classifyAiError({ message: '模型不存在' })).toBe('model_not_found')
    expect(classifyAiError({ message: 'fetch failed' })).toBe('network')
    expect(classifyAiError({ message: 'upstream overloaded' })).toBe('server')
    expect(classifyAiError({ status: 400, message: 'bad parameter' })).toBe('invalid_request')
    expect(classifyAiError({ message: 'something odd' })).toBe('unknown')
  })

  it('returns hints only for known actionable categories', () => {
    for (const category of AI_ERROR_CATEGORIES) expect(typeof aiErrorHint(category)).toBe('string')
    expect(aiErrorHint('auth')).toBeTruthy()
    expect(aiErrorHint('cancelled')).toBe('')
    expect(aiErrorHint('nope')).toBe('')
  })

  it('flags retryable categories', () => {
    expect(isRetryableAiError('rate_limit')).toBe(true)
    expect(isRetryableAiError('network')).toBe(true)
    expect(isRetryableAiError('timeout')).toBe(true)
    expect(isRetryableAiError('server')).toBe(true)
    expect(isRetryableAiError('auth')).toBe(false)
    expect(isRetryableAiError('quota')).toBe(false)
  })
})
