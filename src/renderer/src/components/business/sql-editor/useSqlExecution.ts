import { RangeSet, type Range } from '@codemirror/state'
import { Decoration, GutterMarker, ViewPlugin, gutter } from '@codemirror/view'
import { defaultKeymap, historyKeymap, indentWithTab } from '@codemirror/commands'
import { closeBracketsKeymap } from '@codemirror/autocomplete'
import { splitSqlStatementRanges } from '@shared/sqlStatements'
import { t } from '@/i18n'

// 执行与键盘：语句运行按钮、当前语句高亮、编辑器快捷键
export function useSqlExecution(emit) {
  const sqlKeymap = [
    ...defaultKeymap.filter((binding) => binding.key !== 'Mod-Enter'),
    ...historyKeymap,
    ...closeBracketsKeymap,
    indentWithTab
  ]

  class RunStatementMarker extends GutterMarker {
    from: number
    to: number
    text: string

    constructor(from: number, to: number, text: string) {
      super()
      this.from = from
      this.to = to
      this.text = text
    }

    eq(other: RunStatementMarker) {
      return other.from === this.from && other.to === this.to
    }

    toDOM(): HTMLElement {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'cm-run-stmt-btn'
      button.title = t('执行该语句')
      button.setAttribute('aria-label', t('执行该语句'))
      button.textContent = '▶'
      button.addEventListener('mousedown', (event) => event.preventDefault())
      button.addEventListener('click', (event) => {
        event.preventDefault()
        event.stopPropagation()
        if (this.text) emit('execute', this.text)
      })
      return button
    }
  }

  function buildRunMarkers(state) {
    const markers: Range<GutterMarker>[] = []
    const seenLines = new Set<number>()
    for (const statement of splitSqlStatementRanges(state.doc.toString())) {
      const line = state.doc.lineAt(statement.from)
      if (seenLines.has(line.number)) continue
      seenLines.add(line.number)
      markers.push(new RunStatementMarker(statement.from, statement.to, statement.text).range(line.from))
    }
    return RangeSet.of(markers, true)
  }

  function runGutterExtension() {
    return gutter({
      class: 'cm-run-gutter',
      markers: (view) => buildRunMarkers(view.state)
    })
  }

  function buildStatementDecorations(view) {
    const text = view.state.doc.toString()
    const head = view.state.selection.main.head
    const statement = splitSqlStatementRanges(text).find((item) => head >= item.from && head <= item.to)
    if (!statement) return Decoration.none

    const startLine = view.state.doc.lineAt(statement.from).number
    const endLine = view.state.doc.lineAt(statement.to).number
    const ranges: any[] = []
    for (let number = startLine; number <= endLine; number++) {
      const classes = ['cm-stmt-line']
      if (number === startLine) classes.push('cm-stmt-first')
      if (number === endLine) classes.push('cm-stmt-last')
      ranges.push(Decoration.line({ class: classes.join(' ') }).range(view.state.doc.line(number).from))
    }
    return Decoration.set(ranges)
  }

  function statementOutlineExtension() {
    return ViewPlugin.fromClass(
      class {
        decorations: any

        constructor(view: any) {
          this.decorations = buildStatementDecorations(view)
        }

        update(update: any) {
          if (update.docChanged || update.selectionSet) {
            this.decorations = buildStatementDecorations(update.view)
          }
        }
      },
      {
        decorations: (plugin) => plugin.decorations
      }
    )
  }

  return {
    sqlKeymap,
    runGutterExtension,
    statementOutlineExtension
  }
}
