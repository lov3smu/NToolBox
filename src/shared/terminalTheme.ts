// 终端配色推导：自定义背景时按亮度匹配前景与 ANSI 调色板，保证可读
import { DEFAULT_TERMINAL_THEME_MODE, TERMINAL_THEME_MODES, normalizeTerminalColor } from './terminalSettings'

export const TERMINAL_DEFAULT_BACKGROUND = '#1b1f24'
export const TERMINAL_DARK_FOREGROUND = '#d7dae0'
export const TERMINAL_LIGHT_FOREGROUND = '#1f2329'
export const TERMINAL_BACKGROUND_PRESETS = Object.freeze([
  '#1b1f24',
  '#0d1117',
  '#1e1e2e',
  '#282c34',
  '#2d2a2e',
  '#f5f6f8',
  '#fbf7ef'
])

const DARK_ANSI = Object.freeze({
  black: '#3b4048',
  red: '#e06c75',
  green: '#98c379',
  yellow: '#e5c07b',
  blue: '#61afef',
  magenta: '#c678dd',
  cyan: '#56b6c2',
  white: '#dcdfe4'
})

const LIGHT_ANSI = Object.freeze({
  black: '#383a42',
  red: '#e45649',
  green: '#50a14f',
  yellow: '#c18401',
  blue: '#4078f2',
  magenta: '#a626a4',
  cyan: '#0997b3',
  white: '#6a737d'
})

export function terminalColorRgb(hex) {
  const color = normalizeTerminalColor(hex)
  if (!color) return null
  return {
    r: parseInt(color.slice(1, 3), 16),
    g: parseInt(color.slice(3, 5), 16),
    b: parseInt(color.slice(5, 7), 16)
  }
}

function relativeLuminance(hex) {
  const rgb = terminalColorRgb(hex)
  if (!rgb) return null
  const channel = (value) => {
    const scaled = value / 255
    return scaled <= 0.03928 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(rgb.r) + 0.7152 * channel(rgb.g) + 0.0722 * channel(rgb.b)
}

// 非十六进制（如主题里的 rgb() 写法）无法判亮度，按应用默认深色处理
export function isDarkTerminalColor(hex) {
  const luminance = relativeLuminance(hex)
  return luminance === null ? true : luminance < 0.4
}

function contrastRatio(luminance, other) {
  const lighter = Math.max(luminance, other)
  const darker = Math.min(luminance, other)
  return (lighter + 0.05) / (darker + 0.05)
}

export function readableTerminalForeground(hex) {
  const luminance = relativeLuminance(hex)
  if (luminance === null) return TERMINAL_DARK_FOREGROUND
  const dark = contrastRatio(luminance, relativeLuminance(TERMINAL_DARK_FOREGROUND))
  const light = contrastRatio(luminance, relativeLuminance(TERMINAL_LIGHT_FOREGROUND))
  return dark >= light ? TERMINAL_DARK_FOREGROUND : TERMINAL_LIGHT_FOREGROUND
}

export function resolveTerminalTheme(settings: any = {}, base: any = {}) {
  const tokens = {
    background: TERMINAL_DEFAULT_BACKGROUND,
    foreground: TERMINAL_DARK_FOREGROUND,
    cursorAccent: TERMINAL_DEFAULT_BACKGROUND,
    ...base
  }
  const mode = TERMINAL_THEME_MODES.includes(settings?.theme_mode) ? settings.theme_mode : DEFAULT_TERMINAL_THEME_MODE
  const custom = mode === 'custom' ? normalizeTerminalColor(settings?.background) : ''
  const palette = isDarkTerminalColor(custom || tokens.background) ? DARK_ANSI : LIGHT_ANSI
  if (!custom) return { ...tokens, ...palette }
  return {
    ...tokens,
    background: custom,
    foreground: readableTerminalForeground(custom),
    cursorAccent: custom,
    ...palette
  }
}
