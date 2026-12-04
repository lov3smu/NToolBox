import { EditorView } from '@codemirror/view'
import { EditorState } from '@codemirror/state'
import { indentUnit } from '@codemirror/language'
import { autocompletion } from '@codemirror/autocomplete'
import { hoverThemeFor, resolveThemePreset, themeExtensionsFor } from './themes'

// 编辑器外观：字号、缩进宽度、主题配色、悬停主题与自动补全开关
export function useSqlEditorFormatting(editorSettings) {
  function fontSizeExtension() {
    return EditorView.theme({
      '&': {
        fontSize: `${editorSettings.value.font_size}px`
      }
    })
  }

  function tabSizeExtension() {
    const width = editorSettings.value.tab_size
    return [EditorState.tabSize.of(width), indentUnit.of(' '.repeat(width))]
  }

  function getActiveThemePreset() {
    return resolveThemePreset(editorSettings.value.theme)
  }

  function getThemeExtensions() {
    return themeExtensionsFor(editorSettings.value.theme)
  }

  function getHoverTheme() {
    return hoverThemeFor(editorSettings.value.theme)
  }

  function buildAutocompleteExtension() {
    return editorSettings.value.autocomplete
      ? autocompletion({
          activateOnTyping: true,
          maxRenderedCompletions: 50
        })
      : []
  }

  return {
    fontSizeExtension,
    tabSizeExtension,
    getActiveThemePreset,
    getThemeExtensions,
    getHoverTheme,
    buildAutocompleteExtension
  }
}
