// 终端设置与 PTY 尺寸约束：渲染进程 / 主进程共用

export const TERMINAL_FONT_SIZES = Object.freeze([11, 12, 13, 14, 15, 16, 18])
export const TERMINAL_SCROLLBACK_OPTIONS = Object.freeze([1000, 5000, 10000, 50000])
export const TERMINAL_THEME_MODES = Object.freeze(['auto', 'custom'])
export const DEFAULT_TERMINAL_THEME_MODE = 'auto'
export const DEFAULT_TERMINAL_FONT_SIZE = 13
export const DEFAULT_TERMINAL_SCROLLBACK = 5000
export const TERMINAL_MIN_COLS = 2
export const TERMINAL_MAX_COLS = 500
export const TERMINAL_MIN_ROWS = 1
export const TERMINAL_MAX_ROWS = 300

export function normalizeTerminalSettings(raw: any = {}) {
  const source = raw && typeof raw === 'object' ? raw : {}
  const fontSize = Math.trunc(Number(source.font_size))
  const scrollback = Math.trunc(Number(source.scrollback))
  return {
    shell: String(source.shell || '').slice(0, 512),
    font_size: TERMINAL_FONT_SIZES.includes(fontSize) ? fontSize : DEFAULT_TERMINAL_FONT_SIZE,
    scrollback: TERMINAL_SCROLLBACK_OPTIONS.includes(scrollback) ? scrollback : DEFAULT_TERMINAL_SCROLLBACK,
    theme_mode: TERMINAL_THEME_MODES.includes(source.theme_mode) ? source.theme_mode : DEFAULT_TERMINAL_THEME_MODE,
    background: normalizeTerminalColor(source.background),
    cursor_blink: source.cursor_blink !== false,
    copy_on_select: source.copy_on_select !== false
  }
}

// 只接受 3/6 位十六进制色值并统一为小写 6 位，其余（含 rgb()/命名色）一律丢弃
export function normalizeTerminalColor(value) {
  const text = String(value ?? '')
    .trim()
    .replace(/^#/, '')
  if (/^[0-9a-f]{3}$/i.test(text)) {
    return `#${text
      .split('')
      .map((char) => char + char)
      .join('')
      .toLowerCase()}`
  }
  if (/^[0-9a-f]{6}$/i.test(text)) return `#${text.toLowerCase()}`
  return ''
}

function clampSize(value, min, max, fallback) {
  const num = Math.trunc(Number(value))
  if (!Number.isFinite(num)) return fallback
  return Math.min(Math.max(num, min), max)
}

export function clampTerminalCols(value) {
  return clampSize(value, TERMINAL_MIN_COLS, TERMINAL_MAX_COLS, 80)
}

export function clampTerminalRows(value) {
  return clampSize(value, TERMINAL_MIN_ROWS, TERMINAL_MAX_ROWS, 24)
}

// 仅接受探测到的 shell，避免把任意可执行路径当作登录 shell
export function normalizeTerminalShell(value, allowed) {
  const shell = String(value || '')
  if (!shell) return ''
  const list = Array.isArray(allowed) ? allowed : []
  return list.includes(shell) ? shell : ''
}
