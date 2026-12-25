// @vitest-environment jsdom
import { ref } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const ipcMock = vi.hoisted(() => ({
  dbExportTableFile: vi.fn(),
  dbSaveExportFile: vi.fn()
}))

vi.mock('@/ipc', () => ipcMock)

import { setLocale } from '@/i18n'
import { createExportFlow } from './exportFlow'

function createFlow(exportDialog = ref({ show: false })) {
  const api = { showMessage: vi.fn(async () => {}) }
  const options = {
    exportDelimiter: ref(','),
    exportEncoding: ref('utf8'),
    exportHeader: ref(true)
  }
  const exportMaxRows = ref(50000)
  const flow = createExportFlow({ exportDialog, api, options, exportMaxRows })
  return { flow, exportDialog, api }
}

function makeTableTab(overrides = {}) {
  return {
    type: 'table',
    connectionName: 'local',
    database: 'demo',
    tableName: 'orders',
    primaryKeys: ['id'],
    selectedRows: {},
    rowEdits: {},
    rowDeletes: {},
    filters: null,
    sorts: [],
    searchKeyword: '',
    queryResult: {
      fields: [{ name: 'id' }, { name: 'name' }, { name: 'email' }, { name: 'amount' }],
      rows: [
        { id: 1, name: 'alpha', email: 'alice@example.com', amount: 10 },
        { id: 2, name: 'beta', email: 'bob@example.com', amount: 25 }
      ],
      duration: 42,
      rowCount: 2
    },
    ...overrides
  }
}

beforeEach(() => {
  setLocale('zh-CN')
  ipcMock.dbExportTableFile.mockReset()
  ipcMock.dbSaveExportFile.mockReset()
  ipcMock.dbSaveExportFile.mockResolvedValue({ canceled: false, filePath: '/tmp/report.html' })
})

afterEach(() => {
  localStorage.clear()
})

describe('export flow HTML report', () => {
  it('builds a standalone script-free report from the current page with chart options and masking', async () => {
    const { flow, exportDialog, api } = createFlow()
    const tab = makeTableTab()
    flow.openExportDialog(tab)
    expect(exportDialog.value).toMatchObject({
      format: 'csv',
      scope: 'all',
      reportChartType: 'bar',
      reportLabelField: 'name',
      reportValueField: 'id',
      reportIncludeTable: true
    })

    exportDialog.value.format = 'html'
    exportDialog.value.maskPresets = ['email']
    await flow.executeExport()

    expect(ipcMock.dbExportTableFile).not.toHaveBeenCalled()
    expect(ipcMock.dbSaveExportFile).toHaveBeenCalledTimes(1)
    const [defaultName, content, format] = ipcMock.dbSaveExportFile.mock.calls[0]
    expect(defaultName).toMatch(/^orders_\d{8}_\d{6}\.html$/)
    expect(format).toBe('html')
    expect(content.startsWith('<!DOCTYPE html>')).toBe(true)
    expect(content).toContain('Content-Security-Policy')
    expect(content).not.toContain('<script')
    expect(content).toContain('<svg')
    expect(content).toContain('a***@example.com')
    expect(content).not.toContain('alice@example.com')
    expect(content).toContain('已对以下列应用脱敏')
    expect(content).toContain('42 毫秒')
    expect(ipcMock.dbSaveExportFile.mock.calls[0][3]).toEqual({ encoding: undefined })
    expect(api.showMessage).toHaveBeenCalledWith(expect.stringContaining('已导出 2 行'), 'success')
    expect(exportDialog.value.show).toBe(false)
  })

  it('uses selected rows for HTML report and applies pending row edits', async () => {
    const { flow, exportDialog } = createFlow()
    const tab = makeTableTab({
      selectedRows: { '[1]': true },
      rowEdits: { '[1]': { values: { name: 'alpha-edited' } } }
    })
    flow.openExportDialog(tab, { scope: 'selection' })
    expect(exportDialog.value.scope).toBe('selection')
    exportDialog.value.format = 'html'
    exportDialog.value.reportIncludeTable = false
    await flow.executeExport()

    const [, content] = ipcMock.dbSaveExportFile.mock.calls[0]
    expect(content).toContain('alpha-edited')
    expect(content).not.toContain('beta')
    expect(content).not.toContain('<table>')
    expect(content).toContain('<svg')
  })

  it('keeps whole-table CSV export in main process and supports English reports', async () => {
    ipcMock.dbExportTableFile.mockResolvedValue({
      success: true,
      filePath: '/tmp/orders.csv',
      rowCount: 2,
      truncated: false
    })
    const { flow, exportDialog } = createFlow()
    const tab = makeTableTab()
    flow.openExportDialog(tab)
    await flow.executeExport()
    expect(ipcMock.dbExportTableFile).toHaveBeenCalledTimes(1)
    expect(ipcMock.dbSaveExportFile).not.toHaveBeenCalled()

    setLocale('en-US')
    const queryTab = {
      type: 'query',
      connectionName: 'local',
      database: 'demo',
      tableName: '',
      queryResult: {
        fields: [{ name: 'name' }, { name: 'amount' }],
        rows: [{ name: 'alpha', amount: 10 }],
        sql: 'SELECT name, amount FROM t',
        duration: 5,
        truncated: true,
        rowCount: 50000
      }
    }
    flow.openExportDialog(queryTab)
    exportDialog.value.format = 'html'
    await flow.executeExport()
    const [defaultName, content] = ipcMock.dbSaveExportFile.mock.calls[0]
    expect(defaultName).toMatch(/^query_result_\d{8}_\d{6}\.html$/)
    expect(content).toContain('Query Result Report')
    expect(content).toContain('The query result reached the application row limit')
    expect(content).toContain('50000 rows returned')
    expect(content).toContain('SELECT name, amount FROM t')
  })
})
