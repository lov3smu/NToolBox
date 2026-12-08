import { ref } from 'vue'
import { appearanceBackgroundClear, appearanceBackgroundSelect } from '@/ipc'
import {
  applyBackgroundSettings,
  applyContentWidth,
  applyFontFamily,
  applyFontSize,
  applyTheme,
  applyThemeStyle,
  normalizeBackgroundBlurPreference,
  normalizeBackgroundOpacityPreference,
  normalizeBackgroundSizePreference,
  normalizeContentWidthPreference,
  normalizeFontFamilyPreference,
  normalizeFontSizePreference,
  normalizeThemeStyle
} from '@/utils/theme'
import { applySelectedBackground, clearBackgroundImage } from '@/utils/background'
import { t } from '@/i18n'

export function createAppearanceState({ showError }) {
  const theme = ref('system')
  const themeStyle = ref('sapphire')
  const fontSize = ref('medium')
  const fontFamily = ref('sans')
  const contentWidth = ref('wide')
  const backgroundImage = ref('')
  const backgroundPreview = ref('')
  const backgroundSize = ref('cover')
  const backgroundOpacity = ref(10)
  const backgroundBlur = ref(0)

  function selectTheme(value) {
    theme.value = value
    applyTheme(value)
  }

  function selectThemeStyle(value) {
    themeStyle.value = normalizeThemeStyle(value)
    applyThemeStyle(themeStyle.value)
  }

  function selectFontSize(value) {
    fontSize.value = normalizeFontSizePreference(value)
    applyFontSize(fontSize.value)
  }

  function selectFontFamily(value) {
    fontFamily.value = normalizeFontFamilyPreference(value)
    applyFontFamily(fontFamily.value)
  }

  function selectContentWidth(value) {
    contentWidth.value = normalizeContentWidthPreference(value)
    applyContentWidth(contentWidth.value)
  }

  function selectBackgroundSize(value) {
    backgroundSize.value = normalizeBackgroundSizePreference(value)
    applyBackgroundSettings({ size: backgroundSize.value })
  }

  function updateBackgroundOpacity(value) {
    backgroundOpacity.value = normalizeBackgroundOpacityPreference(value)
    applyBackgroundSettings({ opacity: backgroundOpacity.value })
  }

  function updateBackgroundBlur(value) {
    backgroundBlur.value = normalizeBackgroundBlurPreference(value)
    applyBackgroundSettings({ blur: backgroundBlur.value })
  }

  async function chooseBackgroundImage() {
    try {
      const result = await appearanceBackgroundSelect()
      if (result?.canceled) return
      if (!result?.success) {
        showError(result?.error || t('选择背景图片失败'))
        return
      }
      backgroundImage.value = result.fileName
      backgroundPreview.value = applySelectedBackground(result)
    } catch (e) {
      showError(t('选择背景图片失败: {error}', { error: e.message }))
    }
  }

  async function removeBackgroundImage() {
    try {
      const result = await appearanceBackgroundClear()
      if (!result?.success) {
        showError(t('清除背景图片失败'))
        return
      }
      backgroundImage.value = ''
      backgroundPreview.value = ''
      clearBackgroundImage()
    } catch (e) {
      showError(t('清除背景图片失败: {error}', { error: e.message }))
    }
  }

  return {
    backgroundBlur,
    backgroundImage,
    backgroundOpacity,
    backgroundPreview,
    backgroundSize,
    chooseBackgroundImage,
    contentWidth,
    fontFamily,
    fontSize,
    removeBackgroundImage,
    selectBackgroundSize,
    selectContentWidth,
    selectFontFamily,
    selectFontSize,
    selectTheme,
    selectThemeStyle,
    theme,
    themeStyle,
    updateBackgroundBlur,
    updateBackgroundOpacity
  }
}
