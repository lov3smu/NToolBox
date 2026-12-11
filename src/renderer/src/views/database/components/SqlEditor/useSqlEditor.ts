import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import {
  EditorView,
  keymap,
  lineNumbers,
  highlightActiveLine,
  highlightActiveLineGutter,
  placeholder as cmPlaceholder
} from '@codemirror/view'
import { Compartment, EditorState } from '@codemirror/state'
import { sql, MySQL } from '@codemirror/lang-sql'
import { closeBrackets } from '@codemirror/autocomplete'
import { history } from '@codemirror/commands'
import { defaultHighlightStyle, syntaxHighlighting, bracketMatching, indentOnInput } from '@codemirror/language'
import { sqlCompletion, sqlSchemaFacet } from '@marimo-team/codemirror-sql'
import { splitSqlStatementRanges } from '@shared/sqlStatements'
import { normalizeDatabaseEditorConfig } from '@shared/databaseEditor'
import { useSqlCompletion } from './useSqlCompletion'
import { useSqlEditorFormatting } from './useSqlEditorFormatting'
import { useSqlExecution } from './useSqlExecution'
import { useSqlSchema } from './useSqlSchema'

// SQL 编辑器总装配：状态与扩展分区、内容同步、生命周期与对外 API
export function useSqlEditor(props, emit) {
  const editorContainer = ref(null)
  let editorView = null

  const editorSettings = computed(() => normalizeDatabaseEditorConfig(props.settings))

  const formatting = useSqlEditorFormatting(editorSettings)
  const { fontSizeExtension, tabSizeExtension, getThemeExtensions, buildAutocompleteExtension } = formatting
  const {
    sqlParser,
    buildSqlExtension,
    ddlHoverExtension,
    namespaceSchema,
    scanReferencedDatabases,
    ensureDatabaseNamespace
  } = useSqlSchema({
    props,
    editorSettings,
    getActiveThemePreset: formatting.getActiveThemePreset,
    getHoverTheme: formatting.getHoverTheme
  })
  const { myCompletions } = useSqlCompletion(props, { namespaceSchema, ensureDatabaseNamespace })
  const { sqlKeymap, runGutterExtension, statementOutlineExtension } = useSqlExecution(emit)

  const themeCompartment = new Compartment()
  const schemaCompartment = new Compartment()
  const placeholderCompartment = new Compartment()
  const lineNumbersCompartment = new Compartment()
  const activeLineCompartment = new Compartment()
  const wrapCompartment = new Compartment()
  const autocompleteCompartment = new Compartment()
  const sqlExtensionCompartment = new Compartment()
  const statementOutlineCompartment = new Compartment()
  const runButtonCompartment = new Compartment()
  const ddlHoverCompartment = new Compartment()
  const fontSizeCompartment = new Compartment()
  const tabSizeCompartment = new Compartment()

  function buildActiveLineExtension() {
    return editorSettings.value.active_line ? [highlightActiveLine(), highlightActiveLineGutter()] : []
  }

  function handleThemeChange() {
    if (!editorView) return
    editorView.dispatch({
      effects: [
        themeCompartment.reconfigure(getThemeExtensions()),
        sqlExtensionCompartment.reconfigure(buildSqlExtension())
      ]
    })
  }

  function applyEditorSettings() {
    if (!editorView) return
    const settings = editorSettings.value
    editorView.dispatch({
      effects: [
        themeCompartment.reconfigure(getThemeExtensions()),
        lineNumbersCompartment.reconfigure(settings.line_numbers ? lineNumbers() : []),
        activeLineCompartment.reconfigure(buildActiveLineExtension()),
        wrapCompartment.reconfigure(settings.word_wrap ? EditorView.lineWrapping : []),
        autocompleteCompartment.reconfigure(buildAutocompleteExtension()),
        sqlExtensionCompartment.reconfigure(buildSqlExtension()),
        statementOutlineCompartment.reconfigure(settings.statement_outline ? statementOutlineExtension() : []),
        runButtonCompartment.reconfigure(settings.run_button ? runGutterExtension() : []),
        ddlHoverCompartment.reconfigure(settings.hover_ddl ? ddlHoverExtension() : []),
        fontSizeCompartment.reconfigure(fontSizeExtension()),
        tabSizeCompartment.reconfigure(tabSizeExtension())
      ]
    })
  }

  const createEditor = () => {
    if (!editorContainer.value) return

    const updateListener = EditorView.updateListener.of((update) => {
      if (update.docChanged) {
        const content = update.state.doc.toString()
        emit('update:modelValue', content)
        scanReferencedDatabases(content)
      }
    })

    const settings = editorSettings.value

    const state = EditorState.create({
      doc: props.modelValue,
      extensions: [
        runButtonCompartment.of(settings.run_button ? runGutterExtension() : []),
        lineNumbersCompartment.of(settings.line_numbers ? lineNumbers() : []),
        activeLineCompartment.of(buildActiveLineExtension()),
        bracketMatching(),
        indentOnInput(),
        sql({
          dialect: MySQL,
          upperCaseKeywords: true
        }),
        history(),
        closeBrackets(),
        keymap.of(sqlKeymap),
        placeholderCompartment.of(props.placeholder ? cmPlaceholder(props.placeholder) : []),
        schemaCompartment.of(sqlSchemaFacet.of(props.schema || {})),
        sqlCompletion({ dialect: MySQL, parser: sqlParser }),
        MySQL.language.data.of({ autocomplete: myCompletions }),
        sqlExtensionCompartment.of(buildSqlExtension()),
        statementOutlineCompartment.of(settings.statement_outline ? statementOutlineExtension() : []),
        ddlHoverCompartment.of(settings.hover_ddl ? ddlHoverExtension() : []),
        syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
        autocompleteCompartment.of(buildAutocompleteExtension()),
        themeCompartment.of(getThemeExtensions()),
        fontSizeCompartment.of(fontSizeExtension()),
        tabSizeCompartment.of(tabSizeExtension()),
        wrapCompartment.of(settings.word_wrap ? EditorView.lineWrapping : []),
        updateListener,
        EditorState.allowMultipleSelections.of(false)
      ]
    })

    editorView = new EditorView({
      state,
      parent: editorContainer.value
    })
  }

  const setContent = (content) => {
    if (!editorView) return
    const currentContent = editorView.state.doc.toString()
    if (content !== currentContent) {
      editorView.dispatch({
        changes: {
          from: 0,
          to: editorView.state.doc.length,
          insert: content
        }
      })
    }
  }

  watch(
    () => props.modelValue,
    (newVal) => {
      setContent(newVal)
    }
  )

  watch(namespaceSchema, (schema) => {
    if (!editorView) return
    editorView.dispatch({
      effects: [
        schemaCompartment.reconfigure(sqlSchemaFacet.of(schema || {})),
        // 重装诊断扩展，让刚加载的跨库命名空间立刻参与校验（否则要等到下次编辑）
        sqlExtensionCompartment.reconfigure(buildSqlExtension())
      ]
    })
  })

  watch(
    () => [props.connectionName, props.databases],
    () => {
      scanReferencedDatabases(editorView?.state.doc.toString() || '')
    }
  )

  watch(
    () => props.placeholder,
    (value) => {
      if (!editorView) return
      editorView.dispatch({
        effects: placeholderCompartment.reconfigure(value ? cmPlaceholder(value) : [])
      })
    }
  )

  watch(editorSettings, () => applyEditorSettings())

  onMounted(() => {
    createEditor()
    scanReferencedDatabases(props.modelValue || '')
    window.addEventListener('ntb-theme-changed', handleThemeChange)
  })

  onUnmounted(() => {
    window.removeEventListener('ntb-theme-changed', handleThemeChange)
    if (editorView) {
      editorView.destroy()
    }
  })

  const editorApi = {
    getContent: () => editorView?.state.doc.toString() || '',
    getSelection: () => {
      if (!editorView) return ''
      const selection = editorView.state.selection.main
      if (selection.from === selection.to) {
        return ''
      }
      return editorView.state.doc.sliceString(selection.from, selection.to)
    },
    getSelectionOrAll: () => {
      if (!editorView) return ''
      const selection = editorView.state.selection.main
      if (selection.from === selection.to) {
        return editorView.state.doc.toString()
      }
      return editorView.state.doc.sliceString(selection.from, selection.to)
    },
    getStatementAtCursor: () => {
      if (!editorView) return ''
      const text = editorView.state.doc.toString()
      const head = editorView.state.selection.main.head
      const statement = splitSqlStatementRanges(text).find((item) => head >= item.from && head <= item.to)
      return statement?.text || ''
    },
    revealPosition: (line, column = 1) => {
      if (!editorView) return
      const doc = editorView.state.doc
      const lineNumber = Math.min(Math.max(1, Number(line) || 1), doc.lines)
      const target = doc.line(lineNumber)
      const offset = Math.max(0, (Number(column) || 1) - 1)
      editorView.dispatch({
        selection: { anchor: Math.min(target.to, target.from + offset) },
        scrollIntoView: true
      })
      editorView.focus()
    },
    replaceSelection: (text) => {
      if (!editorView) return
      const selection = editorView.state.selection.main
      editorView.dispatch({
        changes: { from: selection.from, to: selection.to, insert: text },
        selection: { anchor: selection.from + text.length },
        scrollIntoView: true
      })
      editorView.focus()
    },
    setContent,
    focus: () => editorView?.focus(),
    clear: () => setContent('')
  }

  return {
    editorContainer,
    editorApi
  }
}
