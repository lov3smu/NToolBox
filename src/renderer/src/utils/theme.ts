import {
  BACKGROUND_BLUR_RANGE,
  BACKGROUND_OPACITY_RANGE,
  VALID_BACKGROUND_SIZES,
  VALID_CONTENT_WIDTHS,
  VALID_FONT_FAMILIES,
  VALID_THEME_STYLES
} from '@shared/constants/app'

const STORAGE_KEY = 'ntb_theme'
const STYLE_STORAGE_KEY = 'ntb_theme_style'
const FONT_SIZE_STORAGE_KEY = 'ntb_font_size'
const FONT_FAMILY_STORAGE_KEY = 'ntb_font_family'
const CONTENT_WIDTH_STORAGE_KEY = 'ntb_content_width'
const BACKGROUND_SIZE_STORAGE_KEY = 'ntb_background_size'
const BACKGROUND_OPACITY_STORAGE_KEY = 'ntb_background_opacity'
const BACKGROUND_BLUR_STORAGE_KEY = 'ntb_background_blur'
const VALID_PREFERENCES = ['system', 'light', 'dark']
export const THEME_STYLES = VALID_THEME_STYLES
export const FONT_FAMILIES = VALID_FONT_FAMILIES
export const CONTENT_WIDTHS = VALID_CONTENT_WIDTHS
export const BACKGROUND_SIZES = VALID_BACKGROUND_SIZES
export const BACKGROUND_OPACITY_LIMIT = BACKGROUND_OPACITY_RANGE
export const BACKGROUND_BLUR_LIMIT = BACKGROUND_BLUR_RANGE
export const FONT_SIZE_SCALES = {
  small: 0.9,
  medium: 1,
  large: 1.1,
  xlarge: 1.2
}

const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')

let preference = 'system'
let stylePreference = 'sapphire'
let fontSizePreference = 'medium'
let fontFamilyPreference = 'sans'
let contentWidthPreference = 'wide'
let backgroundSizePreference = 'cover'
let backgroundOpacityPreference = 10
let backgroundBlurPreference = 0
let systemListenerAttached = false

function normalize(value) {
  return VALID_PREFERENCES.includes(value) ? value : 'system'
}

function normalizeStyle(value) {
  if (value === 'default') return 'sapphire'
  return THEME_STYLES.includes(value) ? value : 'sapphire'
}

function normalizeFontSize(value) {
  return Object.hasOwn(FONT_SIZE_SCALES, value) ? value : 'medium'
}

function normalizeFontFamily(value) {
  return FONT_FAMILIES.includes(value) ? value : 'sans'
}

function normalizeContentWidth(value) {
  return CONTENT_WIDTHS.includes(value) ? value : 'wide'
}

function normalizeBackgroundSize(value) {
  return BACKGROUND_SIZES.includes(value) ? value : 'cover'
}

function clampNumber(value: unknown, [min, max]: readonly [number, number], fallback: number): number {
  const num = Number(value)
  if (!Number.isFinite(num)) return fallback
  return Math.min(max, Math.max(min, Math.round(num)))
}

function normalizeBackgroundOpacity(value) {
  return clampNumber(value, BACKGROUND_OPACITY_LIMIT, 10)
}

function normalizeBackgroundBlur(value) {
  return clampNumber(value, BACKGROUND_BLUR_LIMIT, 0)
}

export function normalizeThemeStyle(value) {
  return normalizeStyle(value)
}

export function normalizeFontSizePreference(value) {
  return normalizeFontSize(value)
}

export function normalizeFontFamilyPreference(value) {
  return normalizeFontFamily(value)
}

export function normalizeContentWidthPreference(value) {
  return normalizeContentWidth(value)
}

export function normalizeBackgroundSizePreference(value) {
  return normalizeBackgroundSize(value)
}

export function normalizeBackgroundOpacityPreference(value) {
  return normalizeBackgroundOpacity(value)
}

export function normalizeBackgroundBlurPreference(value) {
  return normalizeBackgroundBlur(value)
}

export function getResolvedTheme(pref = preference) {
  return normalize(pref) === 'system' ? (mediaQuery.matches ? 'dark' : 'light') : normalize(pref)
}

export function getThemePreference() {
  return preference
}

export function getThemeStylePreference() {
  return stylePreference
}

export function getFontSizePreference() {
  return fontSizePreference
}

export function getFontFamilyPreference() {
  return fontFamilyPreference
}

export function getContentWidthPreference() {
  return contentWidthPreference
}

export function getBackgroundSizePreference() {
  return backgroundSizePreference
}

export function getBackgroundOpacityPreference() {
  return backgroundOpacityPreference
}

export function getBackgroundBlurPreference() {
  return backgroundBlurPreference
}

function dispatchThemeChange() {
  window.dispatchEvent(
    new CustomEvent('ntb-theme-changed', {
      detail: {
        theme: getResolvedTheme(),
        preference,
        style: stylePreference,
        fontSize: fontSizePreference
      }
    })
  )
}

export function applyTheme(pref, { persist = true } = {}) {
  preference = normalize(pref)
  document.documentElement.dataset.theme = getResolvedTheme()
  document.documentElement.dataset.themePreference = preference
  if (persist) localStorage.setItem(STORAGE_KEY, preference)
  dispatchThemeChange()
  return getResolvedTheme()
}

export function applyThemeStyle(style, { persist = true } = {}) {
  stylePreference = normalizeStyle(style)
  document.documentElement.dataset.themeStyle = stylePreference
  if (persist) localStorage.setItem(STYLE_STORAGE_KEY, stylePreference)
  dispatchThemeChange()
  return stylePreference
}

export function applyFontSize(size, { persist = true } = {}) {
  fontSizePreference = normalizeFontSize(size)
  const root = document.documentElement
  const wasChanging = root.dataset.fontSizeChanging !== undefined
  root.dataset.fontSizeChanging = ''
  root.dataset.fontSize = fontSizePreference
  root.style.setProperty('--font-scale', String(FONT_SIZE_SCALES[fontSizePreference]))
  if (persist) localStorage.setItem(FONT_SIZE_STORAGE_KEY, fontSizePreference)
  dispatchThemeChange()
  if (!wasChanging) {
    const done = () => delete root.dataset.fontSizeChanging
    globalThis.requestAnimationFrame(() => globalThis.requestAnimationFrame(done))
    globalThis.setTimeout(done, 120)
  }
  return fontSizePreference
}

export function applyFontFamily(family, { persist = true } = {}) {
  fontFamilyPreference = normalizeFontFamily(family)
  document.documentElement.dataset.fontFamily = fontFamilyPreference
  if (persist) localStorage.setItem(FONT_FAMILY_STORAGE_KEY, fontFamilyPreference)
  return fontFamilyPreference
}

export function applyContentWidth(width, { persist = true } = {}) {
  contentWidthPreference = normalizeContentWidth(width)
  document.documentElement.dataset.contentWidth = contentWidthPreference
  if (persist) localStorage.setItem(CONTENT_WIDTH_STORAGE_KEY, contentWidthPreference)
  return contentWidthPreference
}

export function applyBackgroundImage(url) {
  const root = document.documentElement
  if (typeof url === 'string' && url) {
    root.style.setProperty('--app-background-image', `url("${url}")`)
    root.dataset.backgroundImage = ''
  } else {
    root.style.removeProperty('--app-background-image')
    delete root.dataset.backgroundImage
  }
}

interface BackgroundSettings {
  size?: unknown
  opacity?: unknown
  blur?: unknown
}

export function applyBackgroundSettings(
  { size, opacity, blur }: BackgroundSettings = {},
  { persist = true }: { persist?: boolean } = {}
) {
  const root = document.documentElement
  if (size !== undefined) backgroundSizePreference = normalizeBackgroundSize(size)
  if (opacity !== undefined) backgroundOpacityPreference = normalizeBackgroundOpacity(opacity)
  if (blur !== undefined) backgroundBlurPreference = normalizeBackgroundBlur(blur)
  root.dataset.backgroundSize = backgroundSizePreference
  root.style.setProperty('--app-background-opacity', String(backgroundOpacityPreference / 100))
  root.style.setProperty('--app-background-blur', `${backgroundBlurPreference}px`)
  if (persist) {
    localStorage.setItem(BACKGROUND_SIZE_STORAGE_KEY, backgroundSizePreference)
    localStorage.setItem(BACKGROUND_OPACITY_STORAGE_KEY, String(backgroundOpacityPreference))
    localStorage.setItem(BACKGROUND_BLUR_STORAGE_KEY, String(backgroundBlurPreference))
  }
  return {
    size: backgroundSizePreference,
    opacity: backgroundOpacityPreference,
    blur: backgroundBlurPreference
  }
}

export function initTheme() {
  applyTheme(localStorage.getItem(STORAGE_KEY) || 'system', { persist: false })
  applyThemeStyle(localStorage.getItem(STYLE_STORAGE_KEY) || 'sapphire', { persist: false })
  applyFontSize(localStorage.getItem(FONT_SIZE_STORAGE_KEY) || 'medium', { persist: false })
  applyFontFamily(localStorage.getItem(FONT_FAMILY_STORAGE_KEY) || 'sans', { persist: false })
  applyContentWidth(localStorage.getItem(CONTENT_WIDTH_STORAGE_KEY) || 'wide', { persist: false })
  applyBackgroundSettings(
    {
      size: localStorage.getItem(BACKGROUND_SIZE_STORAGE_KEY) || 'cover',
      opacity: localStorage.getItem(BACKGROUND_OPACITY_STORAGE_KEY) ?? 10,
      blur: localStorage.getItem(BACKGROUND_BLUR_STORAGE_KEY) ?? 0
    },
    { persist: false }
  )

  if (!systemListenerAttached) {
    mediaQuery.addEventListener('change', () => {
      if (preference === 'system') applyTheme('system', { persist: false })
    })
    systemListenerAttached = true
  }
}

export function syncThemeFromConfig(theme) {
  if (typeof theme === 'string' && normalize(theme) !== preference) {
    applyTheme(theme)
  }
}

export function syncThemeStyleFromConfig(style) {
  if (typeof style === 'string' && normalizeStyle(style) !== stylePreference) {
    applyThemeStyle(style)
  }
}

export function syncFontSizeFromConfig(size) {
  if (typeof size === 'string' && normalizeFontSize(size) !== fontSizePreference) {
    applyFontSize(size)
  }
}

export function syncFontFamilyFromConfig(family) {
  if (typeof family === 'string' && normalizeFontFamily(family) !== fontFamilyPreference) {
    applyFontFamily(family)
  }
}

export function syncContentWidthFromConfig(width) {
  if (typeof width === 'string' && normalizeContentWidth(width) !== contentWidthPreference) {
    applyContentWidth(width)
  }
}

export function syncBackgroundSettingsFromConfig({ size, opacity, blur }: BackgroundSettings = {}) {
  const nextSize = normalizeBackgroundSize(size)
  const nextOpacity = normalizeBackgroundOpacity(opacity)
  const nextBlur = normalizeBackgroundBlur(blur)
  if (
    nextSize !== backgroundSizePreference ||
    nextOpacity !== backgroundOpacityPreference ||
    nextBlur !== backgroundBlurPreference
  ) {
    applyBackgroundSettings({ size: nextSize, opacity: nextOpacity, blur: nextBlur })
  }
}
