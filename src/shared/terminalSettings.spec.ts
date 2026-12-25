import { describe, expect, it } from 'vitest'
import {
  clampTerminalCols,
  clampTerminalRows,
  DEFAULT_TERMINAL_FONT_SIZE,
  DEFAULT_TERMINAL_SCROLLBACK,
  DEFAULT_TERMINAL_THEME_MODE,
  normalizeTerminalColor,
  normalizeTerminalSettings,
  normalizeTerminalShell
} from './terminalSettings'

describe('normalizeTerminalSettings', () => {
  it('fills defaults', () => {
    expect(normalizeTerminalSettings()).toEqual({
      shell: '',
      font_size: DEFAULT_TERMINAL_FONT_SIZE,
      scrollback: DEFAULT_TERMINAL_SCROLLBACK,
      theme_mode: DEFAULT_TERMINAL_THEME_MODE,
      background: '',
      cursor_blink: true,
      copy_on_select: true
    })
  })

  it('keeps preset values and rejects invalid ones', () => {
    const settings = normalizeTerminalSettings({
      shell: '/bin/zsh',
      font_size: 15,
      scrollback: 10000,
      theme_mode: 'custom',
      background: '#0D1117',
      cursor_blink: false,
      copy_on_select: false
    })
    expect(settings.font_size).toBe(15)
    expect(settings.scrollback).toBe(10000)
    expect(settings.theme_mode).toBe('custom')
    expect(settings.background).toBe('#0d1117')
    expect(settings.cursor_blink).toBe(false)
    expect(settings.copy_on_select).toBe(false)

    const invalid = normalizeTerminalSettings({
      font_size: 17,
      scrollback: 1234,
      theme_mode: 'neon',
      background: 'red'
    })
    expect(invalid.font_size).toBe(DEFAULT_TERMINAL_FONT_SIZE)
    expect(invalid.scrollback).toBe(DEFAULT_TERMINAL_SCROLLBACK)
    expect(invalid.theme_mode).toBe(DEFAULT_TERMINAL_THEME_MODE)
    expect(invalid.background).toBe('')
  })
})

describe('normalizeTerminalColor', () => {
  it('accepts hex colors only', () => {
    expect(normalizeTerminalColor('#1B1F24')).toBe('#1b1f24')
    expect(normalizeTerminalColor('abc')).toBe('#aabbcc')
    expect(normalizeTerminalColor(' #fff ')).toBe('#ffffff')
    expect(normalizeTerminalColor('rgb(1, 2, 3)')).toBe('')
    expect(normalizeTerminalColor('#12345')).toBe('')
    expect(normalizeTerminalColor(undefined)).toBe('')
  })
})

describe('clampTerminalCols / clampTerminalRows', () => {
  it('clamps sizes into a safe range', () => {
    expect(clampTerminalCols(120)).toBe(120)
    expect(clampTerminalCols(0)).toBe(2)
    expect(clampTerminalCols(9999)).toBe(500)
    expect(clampTerminalCols('abc')).toBe(80)
    expect(clampTerminalRows(40)).toBe(40)
    expect(clampTerminalRows(0)).toBe(1)
    expect(clampTerminalRows(9999)).toBe(300)
  })
})

describe('normalizeTerminalShell', () => {
  it('only accepts detected shells', () => {
    expect(normalizeTerminalShell('/bin/bash', ['/bin/bash', '/bin/zsh'])).toBe('/bin/bash')
    expect(normalizeTerminalShell('/usr/bin/fish', ['/bin/bash'])).toBe('')
    expect(normalizeTerminalShell('', ['/bin/bash'])).toBe('')
  })
})
