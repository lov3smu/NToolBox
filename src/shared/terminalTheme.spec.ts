import { describe, expect, it } from 'vitest'
import {
  isDarkTerminalColor,
  readableTerminalForeground,
  resolveTerminalTheme,
  terminalColorRgb,
  TERMINAL_DARK_FOREGROUND,
  TERMINAL_DEFAULT_BACKGROUND,
  TERMINAL_LIGHT_FOREGROUND
} from './terminalTheme'

const BASE = {
  background: '#1e1f25',
  foreground: '#d7dae0',
  cursor: '#4f9cf9',
  cursorAccent: '#1e1f25',
  selectionBackground: 'rgba(132, 148, 245, 0.3)'
}

describe('terminalColorRgb', () => {
  it('parses hex and rejects anything else', () => {
    expect(terminalColorRgb('#1b1f24')).toEqual({ r: 27, g: 31, b: 36 })
    expect(terminalColorRgb('fff')).toEqual({ r: 255, g: 255, b: 255 })
    expect(terminalColorRgb('not-a-color')).toBeNull()
  })
})

describe('isDarkTerminalColor', () => {
  it('splits light and dark backgrounds', () => {
    expect(isDarkTerminalColor('#000000')).toBe(true)
    expect(isDarkTerminalColor('#1e1f25')).toBe(true)
    expect(isDarkTerminalColor('#ffffff')).toBe(false)
    expect(isDarkTerminalColor('#fbf7ef')).toBe(false)
  })

  it('treats unparseable values as dark to match the app default', () => {
    expect(isDarkTerminalColor('rgb(30, 31, 37)')).toBe(true)
    expect(isDarkTerminalColor('')).toBe(true)
  })
})

describe('readableTerminalForeground', () => {
  it('picks the higher-contrast text color', () => {
    expect(readableTerminalForeground('#1e1f25')).toBe(TERMINAL_DARK_FOREGROUND)
    expect(readableTerminalForeground('#ffffff')).toBe(TERMINAL_LIGHT_FOREGROUND)
    expect(readableTerminalForeground('nonsense')).toBe(TERMINAL_DARK_FOREGROUND)
  })
})

describe('resolveTerminalTheme', () => {
  it('keeps theme tokens when following the app theme', () => {
    const theme = resolveTerminalTheme({ theme_mode: 'auto', background: '#ffffff' }, BASE)
    expect(theme.background).toBe('#1e1f25')
    expect(theme.foreground).toBe('#d7dae0')
    expect(theme.cursor).toBe('#4f9cf9')
    expect(theme.selectionBackground).toBe('rgba(132, 148, 245, 0.3)')
    expect(theme.white).toBe('#dcdfe4')
  })

  it('switches the ANSI palette for a light app theme', () => {
    const theme = resolveTerminalTheme({ theme_mode: 'auto' }, { ...BASE, background: '#ffffff' })
    expect(theme.white).toBe('#6a737d')
    expect(theme.red).toBe('#e45649')
  })

  it('derives readable colors from a custom background', () => {
    const theme = resolveTerminalTheme({ theme_mode: 'custom', background: '#F5F6F8' }, BASE)
    expect(theme.background).toBe('#f5f6f8')
    expect(theme.foreground).toBe(TERMINAL_LIGHT_FOREGROUND)
    expect(theme.cursorAccent).toBe('#f5f6f8')
    expect(theme.white).toBe('#6a737d')
  })

  it('falls back to defaults for missing or invalid settings', () => {
    expect(resolveTerminalTheme().background).toBe(TERMINAL_DEFAULT_BACKGROUND)
    const theme = resolveTerminalTheme({ theme_mode: 'custom', background: 'tomato' }, BASE)
    expect(theme.background).toBe('#1e1f25')
    expect(theme.foreground).toBe('#d7dae0')
  })
})
