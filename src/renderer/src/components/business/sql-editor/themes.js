import { EditorView } from '@codemirror/view'
import { oneDark } from '@codemirror/theme-one-dark'
import { aura, config as auraConfig } from '@ddietr/codemirror-themes/aura'
import { dracula, config as draculaConfig } from '@ddietr/codemirror-themes/dracula'
import { githubDark, config as githubDarkConfig } from '@ddietr/codemirror-themes/github-dark'
import { githubLight, config as githubLightConfig } from '@ddietr/codemirror-themes/github-light'
import { materialDark, config as materialDarkConfig } from '@ddietr/codemirror-themes/material-dark'
import { materialLight, config as materialLightConfig } from '@ddietr/codemirror-themes/material-light'
import { solarizedDark, config as solarizedDarkConfig } from '@ddietr/codemirror-themes/solarized-dark'
import { solarizedLight, config as solarizedLightConfig } from '@ddietr/codemirror-themes/solarized-light'
import { tokyoNight, config as tokyoNightConfig } from '@ddietr/codemirror-themes/tokyo-night'
import { tokyoNightDay, config as tokyoNightDayConfig } from '@ddietr/codemirror-themes/tokyo-night-day'
import { tokyoNightStorm, config as tokyoNightStormConfig } from '@ddietr/codemirror-themes/tokyo-night-storm'
import { defaultSqlHoverTheme } from '@marimo-team/codemirror-sql'
import { getResolvedTheme } from '@/utils/theme'

// 主题预设与配色构建：布局基座、跟随主题变量、预设编辑器主题及其配色
const MONO_FONT = "'Consolas', 'Monaco', 'Courier New', monospace"

export const layoutTheme = EditorView.theme({
  '&': {
    height: '100%',
    fontFamily: MONO_FONT
  },
  '.cm-content': {
    padding: '10px 0',
    minHeight: '100px'
  },
  '.cm-line': {
    padding: '0 10px'
  },
  '.cm-tooltip-autocomplete': {
    borderRadius: '4px',
    boxShadow: 'var(--shadow-md)',
    fontFamily: "'Consolas', 'Monaco', monospace",
    fontSize: '13px'
  },
  '.cm-tooltip-autocomplete ul': {
    maxHeight: '280px'
  },
  '.cm-tooltip-autocomplete li': {
    padding: '4px 8px',
    lineHeight: '1.5'
  },
  '.cm-completionDetail': {
    marginLeft: '10px',
    fontStyle: 'normal',
    fontSize: '12px'
  },
  '.cm-tooltip.cm-completionInfo': {
    padding: '8px 10px',
    maxWidth: '320px',
    borderRadius: '4px',
    fontFamily: "'Consolas', 'Monaco', monospace",
    fontSize: '12px',
    lineHeight: '1.6'
  },
  '.cm-completionLabel': {
    fontFamily: "'Consolas', 'Monaco', monospace"
  },
  '.cm-tooltip-lint': {
    borderRadius: '4px',
    boxShadow: 'var(--shadow-md)'
  },
  '.cm-diagnostic': {
    fontFamily: "'Consolas', 'Monaco', monospace",
    fontSize: '12px'
  },
  '.cm-run-gutter': {
    width: '22px'
  },
  '.cm-run-stmt-btn': {
    width: '18px',
    height: '18px',
    padding: '0',
    border: 'none',
    borderRadius: '4px',
    background: 'transparent',
    fontSize: '10px',
    lineHeight: '18px',
    textAlign: 'center',
    cursor: 'pointer',
    opacity: '0.6'
  },
  '.cm-ntb-ddl': {
    maxWidth: '560px',
    padding: '8px 10px',
    fontFamily: MONO_FONT
  },
  '.cm-ntb-ddl-title': {
    marginBottom: '6px',
    fontSize: '12px',
    fontWeight: '600'
  },
  '.cm-ntb-ddl-code': {
    margin: '0',
    maxHeight: '260px',
    overflow: 'auto',
    fontSize: '12px',
    lineHeight: '1.5',
    whiteSpace: 'pre'
  },
  '.cm-ntb-ddl-empty': {
    fontSize: '12px'
  }
})

export const autoColorTheme = EditorView.theme({
  '&': {
    backgroundColor: 'var(--editor-bg)',
    color: 'var(--text-primary)'
  },
  '.cm-content': {
    caretColor: 'var(--editor-caret)',
    backgroundColor: 'var(--editor-bg)'
  },
  '.cm-gutters': {
    backgroundColor: 'var(--editor-gutter-bg)',
    borderRight: '1px solid var(--editor-border)',
    color: 'var(--text-tertiary)'
  },
  '.cm-selectionBackground': {
    backgroundColor: 'var(--editor-selection)'
  },
  '.cm-cursor': {
    borderLeftColor: 'var(--editor-caret)'
  },
  '.cm-tooltip-autocomplete': {
    backgroundColor: 'var(--panel-elevated)',
    border: '1px solid rgba(var(--accent-rgb), 0.3)',
    color: 'var(--text-primary)'
  },
  '.cm-completionIcon': {
    color: 'var(--accent-color)',
    opacity: '0.9'
  },
  '.cm-completionDetail': {
    color: 'var(--text-tertiary)'
  },
  '.cm-completionMatchedText': {
    textDecoration: 'none',
    color: 'var(--accent-color)',
    fontWeight: '600'
  },
  '.cm-tooltip.cm-completionInfo': {
    border: '1px solid var(--border-color)',
    backgroundColor: 'var(--panel-elevated)',
    color: 'var(--text-secondary)'
  },
  '.cm-tooltip-autocomplete li[aria-selected]': {
    backgroundColor: 'rgba(var(--accent-rgb), 0.18)',
    color: 'var(--text-primary)'
  },
  '.cm-tooltip-lint': {
    backgroundColor: 'var(--panel-elevated)',
    border: '1px solid var(--border-color)',
    color: 'var(--text-primary)'
  },
  '.cm-diagnostic-error': {
    borderLeftColor: 'var(--error-color)'
  },
  '.cm-diagnostic-warning': {
    borderLeftColor: 'var(--warning-color)'
  },
  '.cm-lintRange-error': {
    backgroundImage: 'none',
    textDecoration: 'underline wavy var(--error-color)',
    textUnderlineOffset: '2px'
  },
  '.cm-lintRange-warning': {
    backgroundImage: 'none',
    textDecoration: 'underline wavy var(--warning-color)',
    textUnderlineOffset: '2px'
  },
  '.cm-run-stmt-btn': {
    color: 'var(--accent-color)'
  },
  '.cm-run-stmt-btn:hover': {
    background: 'rgba(var(--accent-rgb), 0.16)',
    opacity: '1'
  },
  '.cm-stmt-line': {
    backgroundColor: 'rgba(var(--accent-rgb), 0.045)',
    boxShadow: 'inset 2px 0 0 rgba(var(--accent-rgb), 0.35), inset -1px 0 0 rgba(var(--accent-rgb), 0.18)'
  },
  '.cm-stmt-first': {
    boxShadow:
      'inset 2px 0 0 rgba(var(--accent-rgb), 0.35), inset -1px 0 0 rgba(var(--accent-rgb), 0.18), inset 0 1px 0 rgba(var(--accent-rgb), 0.22)'
  },
  '.cm-stmt-last': {
    boxShadow:
      'inset 2px 0 0 rgba(var(--accent-rgb), 0.35), inset -1px 0 0 rgba(var(--accent-rgb), 0.18), inset 0 -1px 0 rgba(var(--accent-rgb), 0.22)'
  },
  '.cm-stmt-first.cm-stmt-last': {
    boxShadow:
      'inset 2px 0 0 rgba(var(--accent-rgb), 0.35), inset -1px 0 0 rgba(var(--accent-rgb), 0.18), inset 0 1px 0 rgba(var(--accent-rgb), 0.22), inset 0 -1px 0 rgba(var(--accent-rgb), 0.22)'
  },
  '.cm-ntb-ddl-title': {
    color: 'var(--accent-color)'
  },
  '.cm-ntb-ddl-code': {
    color: 'var(--text-primary)'
  },
  '.cm-ntb-ddl-empty': {
    color: 'var(--text-tertiary)'
  }
})

const ONE_DARK_CONFIG = {
  dark: true,
  background: '#282c34',
  foreground: '#abb2bf',
  selection: '#3e4451',
  cursor: '#528bff',
  dropdownBackground: '#21252b',
  dropdownBorder: '#181a1f',
  activeLine: '#2c313a',
  lineNumber: '#7d8799',
  invalid: '#e06c75',
  function: '#61afef',
  keyword: '#c678dd',
  type: '#e5c07b',
  string: '#98c379',
  number: '#d19a66',
  variable: '#e06c75',
  comment: '#7d8799'
}

const LIGHT_CONFIG = {
  dark: false,
  background: '#ffffff',
  foreground: '#1f2328',
  selection: '#b6d7ff',
  cursor: '#0969da',
  dropdownBackground: '#ffffff',
  dropdownBorder: '#d0d7de',
  activeLine: '#f3f5f8',
  lineNumber: '#8c959f',
  invalid: '#cf222e',
  function: '#8250df',
  keyword: '#0550ae',
  type: '#0550ae',
  string: '#0a7d38',
  number: '#b35900',
  variable: '#0969da',
  comment: '#6e7781'
}

const THEME_PRESETS = {
  light: { extension: [], config: LIGHT_CONFIG },
  'one-dark': { extension: oneDark, config: ONE_DARK_CONFIG },
  'github-light': { extension: githubLight, config: githubLightConfig },
  'github-dark': { extension: githubDark, config: githubDarkConfig },
  dracula: { extension: dracula, config: draculaConfig },
  'material-light': { extension: materialLight, config: materialLightConfig },
  'material-dark': { extension: materialDark, config: materialDarkConfig },
  'solarized-light': { extension: solarizedLight, config: solarizedLightConfig },
  'solarized-dark': { extension: solarizedDark, config: solarizedDarkConfig },
  'tokyo-night': { extension: tokyoNight, config: tokyoNightConfig },
  'tokyo-night-storm': { extension: tokyoNightStorm, config: tokyoNightStormConfig },
  'tokyo-night-day': { extension: tokyoNightDay, config: tokyoNightDayConfig },
  aura: { extension: aura, config: auraConfig }
}

function buildColorTheme(config) {
  return EditorView.theme({
    '&': {
      backgroundColor: config.background,
      color: config.foreground
    },
    '.cm-content': {
      caretColor: config.cursor
    },
    '.cm-cursor, .cm-dropCursor': {
      borderLeftColor: config.cursor
    },
    '.cm-gutters': {
      backgroundColor: config.background,
      color: config.lineNumber,
      borderRight: `1px solid ${config.dropdownBorder}`
    },
    '.cm-activeLineGutter': {
      backgroundColor: config.activeLine,
      color: config.foreground
    },
    '.cm-activeLine': {
      backgroundColor: config.activeLine
    },
    '.cm-selectionBackground': {
      backgroundColor: config.selection
    },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground': {
      backgroundColor: config.selection
    },
    '.cm-matchingBracket': {
      backgroundColor: config.selection,
      outline: `1px solid ${config.dropdownBorder}`
    },
    '.cm-panels': {
      backgroundColor: config.dropdownBackground,
      color: config.foreground
    }
  })
}

function buildChromeTheme(config) {
  const accent = config.cursor || config.foreground
  const side = config.selection
  const tooltip = {
    backgroundColor: config.dropdownBackground,
    color: config.foreground,
    border: `1px solid ${config.dropdownBorder}`
  }
  return EditorView.theme({
    '.cm-tooltip-autocomplete': tooltip,
    '.cm-completionIcon': {
      color: accent,
      opacity: '0.9'
    },
    '.cm-completionDetail': {
      color: config.lineNumber
    },
    '.cm-completionMatchedText': {
      textDecoration: 'none',
      color: accent,
      fontWeight: '600'
    },
    '.cm-tooltip.cm-completionInfo': tooltip,
    '.cm-tooltip-autocomplete li[aria-selected]': {
      backgroundColor: config.selection,
      color: config.foreground
    },
    '.cm-tooltip-lint': tooltip,
    '.cm-diagnostic-error': {
      borderLeftColor: config.invalid
    },
    '.cm-diagnostic-warning': {
      borderLeftColor: config.function
    },
    '.cm-lintRange-error': {
      backgroundImage: 'none',
      textDecoration: `underline wavy ${config.invalid}`,
      textUnderlineOffset: '2px'
    },
    '.cm-lintRange-warning': {
      backgroundImage: 'none',
      textDecoration: `underline wavy ${config.function}`,
      textUnderlineOffset: '2px'
    },
    '.cm-run-stmt-btn': {
      color: accent
    },
    '.cm-run-stmt-btn:hover': {
      background: config.selection,
      opacity: '1'
    },
    '.cm-stmt-line': {
      backgroundColor: config.activeLine,
      boxShadow: `inset 2px 0 0 ${side}, inset -1px 0 0 ${side}`
    },
    '.cm-stmt-first': {
      boxShadow: `inset 2px 0 0 ${side}, inset -1px 0 0 ${side}, inset 0 1px 0 ${side}`
    },
    '.cm-stmt-last': {
      boxShadow: `inset 2px 0 0 ${side}, inset -1px 0 0 ${side}, inset 0 -1px 0 ${side}`
    },
    '.cm-stmt-first.cm-stmt-last': {
      boxShadow: `inset 2px 0 0 ${side}, inset -1px 0 0 ${side}, inset 0 1px 0 ${side}, inset 0 -1px 0 ${side}`
    },
    '.cm-ntb-ddl-title': {
      color: 'inherit',
      opacity: '0.75'
    },
    '.cm-ntb-ddl-code': {
      color: 'inherit'
    },
    '.cm-ntb-ddl-empty': {
      color: 'inherit',
      opacity: '0.65'
    }
  })
}

export function resolveThemePreset(theme) {
  if (theme === 'auto') {
    return getResolvedTheme() === 'dark' ? THEME_PRESETS['one-dark'] : null
  }
  return THEME_PRESETS[theme] || null
}

export function themeExtensionsFor(theme) {
  const preset = resolveThemePreset(theme)
  if (!preset) return [layoutTheme, autoColorTheme]
  return [layoutTheme, buildColorTheme(preset.config), buildChromeTheme(preset.config), ...preset.extension]
}

export function hoverThemeFor(theme) {
  const preset = resolveThemePreset(theme)
  return defaultSqlHoverTheme(preset?.config?.dark ? 'dark' : 'light')
}
