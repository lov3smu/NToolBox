import { useTableColumns } from './useTableColumns'
import { useTableData } from './useTableData'
import { useTableEditing } from './useTableEditing'
import { useTableFilters } from './useTableFilters'
import { useTableGridKeyboard } from './useTableGridKeyboard'
import { useTableRowMenu } from './useTableRowMenu'
import { useTableToolbar } from './useTableToolbar'

// TableTabView 的装配入口：工具栏 → 列 → 编辑 → 筛选排序 → 数据 → 键盘网格 → 行菜单，单向依赖
export function useTableTab(props) {
  const toolbar = useTableToolbar(props)
  const columns = useTableColumns(props)
  const editing = useTableEditing(props, { columnMeta: columns.columnMeta })
  const filters = useTableFilters(props, { allFields: columns.allFields, columnMeta: columns.columnMeta })
  const data = useTableData(props, {
    fields: columns.fields,
    isFrozenField: columns.isFrozenField,
    frozenStyle: columns.frozenStyle,
    isEditableColumn: editing.isEditableColumn
  })
  const grid = useTableGridKeyboard(props, {
    fields: columns.fields,
    rows: data.rows,
    displayRows: data.displayRows,
    selectedColumn: columns.selectedColumn,
    beginCellEdit: editing.beginCellEdit,
    isEditingCell: editing.isEditingCell,
    showCellViewer: editing.showCellViewer
  })
  const rowMenu = useTableRowMenu(props)

  return { ...toolbar, ...columns, ...editing, ...filters, ...data, ...grid, ...rowMenu }
}
