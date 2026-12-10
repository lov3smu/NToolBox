import { watch } from 'vue'
import { useQueryTabActions } from './useQueryTabActions'
import { useQueryResultEditing } from './useQueryResultEditing'
import { useResultGridState } from './useResultGridState'
import { useResultGridColumns } from './useResultGridColumns'
import { useResultCellMenu } from './useResultCellMenu'
import { useResultHeaderMenu } from './useResultHeaderMenu'

// QueryTabView 的装配入口：工具栏 → 编辑 → 结果网格 → 冻结列 → 单元格/表头菜单，单向依赖
export function useQueryTabResults(props) {
  const actions = useQueryTabActions(props)
  const editing = useQueryResultEditing(props, { isEditableResultField: actions.isEditableResultField })
  const grid = useResultGridState(props, {
    isEditableResultField: actions.isEditableResultField,
    isResultRowDeleted: editing.isResultRowDeleted,
    onResultCellDblclick: editing.onResultCellDblclick
  })
  const columns = useResultGridColumns(props, grid)
  const menu = useResultCellMenu(props, grid, { isEditableResultField: actions.isEditableResultField })
  const headerMenu = useResultHeaderMenu(props, grid, columns)

  watch(
    () => (props.tab.queryResult?.fields || []).map((field) => field.name).join('\u0000'),
    () => {
      grid.resetGridForFields()
      columns.syncFrozenCount(props.tab.queryResult?.fields?.length || 0)
      menu.closeResultCellMenu()
      headerMenu.closeResultHeaderMenu()
    }
  )

  return { ...actions, ...editing, ...grid, ...columns, ...menu, ...headerMenu }
}
