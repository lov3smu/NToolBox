export const DATABASE_EDITOR_THEME_OPTIONS = [
  { value: 'auto', label: '跟随应用主题' },
  { value: 'light', label: '明亮' },
  { value: 'one-dark', label: 'One Dark' },
  { value: 'github-light', label: 'GitHub Light' },
  { value: 'github-dark', label: 'GitHub Dark' },
  { value: 'dracula', label: 'Dracula' },
  { value: 'material-light', label: 'Material Light' },
  { value: 'material-dark', label: 'Material Dark' },
  { value: 'solarized-light', label: 'Solarized Light' },
  { value: 'solarized-dark', label: 'Solarized Dark' },
  { value: 'tokyo-night', label: 'Tokyo Night' },
  { value: 'tokyo-night-storm', label: 'Tokyo Night Storm' },
  { value: 'tokyo-night-day', label: 'Tokyo Night Day' },
  { value: 'aura', label: 'Aura' }
]

export const DATABASE_EDITOR_THEMES = DATABASE_EDITOR_THEME_OPTIONS.map((option) => option.value)

export const DATABASE_EDITOR_FONT_SIZE_OPTIONS = Object.freeze([
  { value: 12, label: '12 px', hint: '紧凑，一屏显示更多 SQL' },
  { value: 13, label: '13 px（默认）', hint: '默认字号' },
  { value: 14, label: '14 px', hint: '更易阅读' },
  { value: 15, label: '15 px', hint: '大字号，适合高分屏' },
  { value: 16, label: '16 px', hint: '最大字号' }
])

export const DATABASE_EDITOR_FONT_SIZES = DATABASE_EDITOR_FONT_SIZE_OPTIONS.map((option) => option.value)
export const DEFAULT_DATABASE_EDITOR_FONT_SIZE = 13

export const DATABASE_EDITOR_TAB_SIZE_OPTIONS = Object.freeze([
  { value: 2, label: '2 空格', hint: '紧凑缩进，适合窄屏' },
  { value: 4, label: '4 空格（默认）', hint: '默认缩进宽度' },
  { value: 8, label: '8 空格', hint: '宽缩进，层级更醒目' }
])

export const DATABASE_EDITOR_TAB_SIZES = DATABASE_EDITOR_TAB_SIZE_OPTIONS.map((option) => option.value)
export const DEFAULT_DATABASE_EDITOR_TAB_SIZE = 4

export const DATABASE_EDITOR_BOOLEAN_KEYS = [
  'line_numbers',
  'run_button',
  'active_line',
  'word_wrap',
  'autocomplete',
  'diagnostics',
  'hover_ddl',
  'statement_outline'
]

export const DEFAULT_DATABASE_EDITOR_CONFIG = Object.freeze({
  theme: 'auto',
  line_numbers: true,
  run_button: true,
  active_line: true,
  word_wrap: true,
  autocomplete: true,
  diagnostics: true,
  hover_ddl: true,
  statement_outline: true,
  font_size: DEFAULT_DATABASE_EDITOR_FONT_SIZE,
  tab_size: DEFAULT_DATABASE_EDITOR_TAB_SIZE
})

export function normalizeDatabaseEditorConfig(raw: any = {}) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  const config: any = { ...DEFAULT_DATABASE_EDITOR_CONFIG }
  if (DATABASE_EDITOR_THEMES.includes(source.theme)) config.theme = source.theme
  if (DATABASE_EDITOR_FONT_SIZES.includes(Number(source.font_size))) config.font_size = Number(source.font_size)
  if (DATABASE_EDITOR_TAB_SIZES.includes(Number(source.tab_size))) config.tab_size = Number(source.tab_size)
  for (const key of DATABASE_EDITOR_BOOLEAN_KEYS) {
    if (typeof source[key] === 'boolean') config[key] = source[key]
  }
  return config
}
