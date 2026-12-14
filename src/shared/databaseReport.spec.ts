import { describe, expect, it } from 'vitest'
import {
  buildDatabaseReportHtml,
  DATABASE_REPORT_LIMITS,
  isNumericReportValue,
  normalizeReportOptions,
  numericReportFields,
  reportFieldNames
} from './databaseReport'

const fields = [{ name: 'name' }, { name: 'amount' }]
const rows = [
  { name: 'alpha', amount: 10 },
  { name: 'beta', amount: 25 }
]

describe('database report', () => {
  it('normalizes report fields and auto-selects chart fields', () => {
    expect(reportFieldNames([{ name: 'a' }, { name: 'a' }, 'b', null])).toEqual(['a', 'b'])
    expect(isNumericReportValue(12)).toBe(true)
    expect(isNumericReportValue(' 3.5 ')).toBe(true)
    expect(isNumericReportValue(true)).toBe(false)
    expect(isNumericReportValue('abc')).toBe(false)
    expect(numericReportFields(fields, rows)).toEqual(['amount'])
    expect(normalizeReportOptions({}, fields, rows)).toEqual({
      chartType: 'bar',
      labelField: 'name',
      valueField: 'amount',
      includeTable: true
    })
    expect(
      normalizeReportOptions(
        { chartType: 'pie', labelField: 'missing', valueField: 'nope', includeTable: false },
        fields,
        rows
      )
    ).toEqual({ chartType: 'pie', labelField: 'name', valueField: 'amount', includeTable: false })
    expect(normalizeReportOptions({ chartType: 'radar' }, fields, rows).chartType).toBe('bar')
  })

  it('generates a standalone, script-free HTML document and escapes all data', () => {
    const html = buildDatabaseReportHtml({
      title: 'Report <x>',
      fields: [{ name: '<img src=x onerror=alert(1)>' }, { name: 'value' }],
      rows: [{ '<img src=x onerror=alert(1)>': '</td><script>alert(1)</script>', value: 5 }],
      sqlQuery: 'SELECT "</pre><script>alert(1)</script>"',
      connectionName: 'local',
      database: 'demo',
      tableName: 'orders',
      duration: 42,
      generatedAt: 1700000000000
    })
    expect(html.startsWith('<!DOCTYPE html>')).toBe(true)
    expect(html).toContain('Content-Security-Policy')
    expect(html).toContain("default-src 'none'")
    expect(html).not.toContain('<script')
    expect(html).not.toContain('onerror=alert(1)>')
    expect(html).not.toContain('</td><script')
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;')
    expect(html).toContain('&lt;/td&gt;&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(html).toContain('&lt;/pre&gt;&lt;script&gt;')
    expect(html).toContain('Report &lt;x&gt;')
    expect(html).toContain('orders')
    expect(html).toContain('42 毫秒')
    expect(html).toContain('<svg')
    expect(html).toContain('<rect')
  })

  it('renders bar, line and pie charts and caps chart points', () => {
    const bar = buildDatabaseReportHtml({ fields, rows, chartType: 'bar' })
    expect(bar).toContain('class="chart"')
    expect(bar).toContain('<rect')
    const line = buildDatabaseReportHtml({ fields, rows, chartType: 'line' })
    expect(line).toContain('<polyline')
    expect(line).toContain('<circle')
    const pieRows = Array.from({ length: 9 }, (_, index) => ({ name: `n${index}`, amount: index + 1 }))
    const pie = buildDatabaseReportHtml({ fields, rows: pieRows, chartType: 'pie' })
    expect(pie).toContain('class="chart pie-chart"')
    expect(pie).toContain('<path')
    expect(pie).toContain('其他')
    expect(pie).toContain('pie-legend')

    const many = Array.from({ length: 130 }, (_, index) => ({ name: `row-${index}`, amount: index + 1 }))
    const capped = buildDatabaseReportHtml({ fields, rows: many })
    expect(capped).toContain(`图表基于前 ${DATABASE_REPORT_LIMITS.maxChartPoints} 行数据绘制`)
    expect(capped).not.toContain('仅展示前 200 行')
    expect(capped).not.toContain('仅展示前 200 行，共 130 行')

    const noNumeric = buildDatabaseReportHtml({
      fields: [{ name: 'name' }],
      rows: [{ name: 'alpha' }]
    })
    expect(noNumeric).not.toContain('<svg')
    expect(noNumeric).toContain('当前结果没有可绘制的数值列')
  })

  it('caps table rows, supports disabling the table and shows truncation notices', () => {
    const tableRows = Array.from({ length: 205 }, (_, index) => ({ name: `n${index}`, amount: index + 1 }))
    const html = buildDatabaseReportHtml({
      fields,
      rows: tableRows,
      truncated: true,
      fetchedRows: 50000,
      locale: 'en-US'
    })
    expect(html).toContain('The query result reached the application row limit')
    expect(html).toContain('50000 rows returned')
    expect(html).toContain('Showing the first 200 of 205 rows.')
    expect(html.match(/<tr>/g)?.length).toBe(DATABASE_REPORT_LIMITS.maxTableRows + 1)
    expect(html).toContain('Query Result Report')

    const noTable = buildDatabaseReportHtml({ fields, rows, includeTable: false })
    expect(noTable).not.toContain('<table>')
    expect(noTable).toContain('<svg')
  })

  it('applies masking before chart aggregation and table rendering', () => {
    const maskedRows = [
      { email: 'alice@example.com', secret: 'token-123', amount: 10 },
      { email: 'bob@example.com', secret: 'token-456', amount: 20 }
    ]
    const html = buildDatabaseReportHtml({
      fields: [{ name: 'email' }, { name: 'secret' }, { name: 'amount' }],
      rows: maskedRows,
      maskPresets: ['email', 'secret'],
      chartType: 'bar',
      labelField: 'email',
      valueField: 'amount'
    })
    expect(html).not.toContain('alice@example.com')
    expect(html).not.toContain('token-123')
    expect(html).toContain('a***@example.com')
    expect(html).toContain('******')
    expect(html).toContain('已对以下列应用脱敏')
    expect(html).toContain('email、secret')
  })

  it('handles empty rows and long cell values safely', () => {
    const empty = buildDatabaseReportHtml({ fields, rows: [] })
    expect(empty).toContain('没有可展示的数据')
    expect(empty).toContain('当前结果没有数据行')
    expect(empty).not.toContain('<svg')

    const longText = 'x'.repeat(DATABASE_REPORT_LIMITS.maxCellChars + 50)
    const html = buildDatabaseReportHtml({
      fields: [{ name: 'note' }],
      rows: [{ note: longText }, { note: null }]
    })
    expect(html).toContain(`${'x'.repeat(DATABASE_REPORT_LIMITS.maxCellChars)}…`)
    expect(html).not.toContain(longText)
    expect(html).toContain('class="cell-null"')
  })
})
