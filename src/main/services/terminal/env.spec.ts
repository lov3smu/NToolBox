import { describe, expect, it } from 'vitest'
import { buildTerminalEnv } from './env'

describe('buildTerminalEnv', () => {
  it('keeps UTF-8 locales and sets terminal capabilities', () => {
    const env = buildTerminalEnv({ LANG: 'zh_CN.UTF-8', LC_ALL: 'zh_CN.UTF-8', PATH: '/usr/bin' }, 'linux')
    expect(env.LANG).toBe('zh_CN.UTF-8')
    expect(env.LC_ALL).toBe('zh_CN.UTF-8')
    expect(env.LC_CTYPE).toBeUndefined()
    expect(env.PATH).toBe('/usr/bin')
    expect(env.TERM).toBe('xterm-256color')
    expect(env.COLORTERM).toBe('truecolor')
  })

  it('replaces a non UTF-8 LC_ALL with a UTF-8 charmap', () => {
    const env = buildTerminalEnv({ LANG: 'zh_CN.GBK', LC_ALL: 'C' }, 'linux')
    expect(env.LC_ALL).toBeUndefined()
    expect(env.LC_CTYPE).toBe('C.UTF-8')
  })

  it('overrides a non UTF-8 LC_CTYPE even when LANG is UTF-8', () => {
    const env = buildTerminalEnv({ LANG: 'zh_CN.UTF-8', LC_CTYPE: 'zh_CN.GBK' }, 'linux')
    expect(env.LC_CTYPE).toBe('C.UTF-8')
  })

  it('falls back when no locale is provided', () => {
    const env = buildTerminalEnv({}, 'linux')
    expect(env.LC_CTYPE).toBe('C.UTF-8')
    expect(buildTerminalEnv({}, 'darwin').LC_CTYPE).toBe('en_US.UTF-8')
  })

  it('leaves Windows environments untouched', () => {
    const env = buildTerminalEnv({ LANG: 'C', ComSpec: 'C:\\Windows\\System32\\cmd.exe' }, 'win32')
    expect(env.LC_CTYPE).toBeUndefined()
    expect(env.LANG).toBe('C')
    expect(env.ComSpec).toBe('C:\\Windows\\System32\\cmd.exe')
  })

  it('drops non-string values', () => {
    const env = buildTerminalEnv({ EMPTY: undefined, COUNT: 1 as unknown as string }, 'linux')
    expect(env.EMPTY).toBeUndefined()
    expect(env.COUNT).toBeUndefined()
  })
})
