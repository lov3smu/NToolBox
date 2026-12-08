import { describe, expect, it } from 'vitest'

import { buildExplainAdvice } from '../src/shared/explainAdvice.js'

const mysqlPlan = {
  query_block: {
    select_id: 1,
    nested_loop: [
      {
        table: {
          table_name: 'orders',
          access_type: 'ref',
          key: 'idx_user',
          rows_examined_per_scan: 10
        }
      },
      {
        table: {
          table_name: 'items',
          access_type: 'ALL',
          rows_examined_per_scan: 2000,
          attached_condition: '(`items`.`order_id` = `orders`.`id`)'
        }
      }
    ],
    ordering_operation: { using_filesort: true }
  }
}

const postgresPlan = [
  {
    Plan: {
      'Node Type': 'Seq Scan',
      'Relation Name': 'orders',
      'Plan Rows': 5000,
      Filter: '(status = 1)',
      Plans: []
    }
  }
]

describe('buildExplainAdvice', () => {
  it('suggests an index for a MySQL full table scan', () => {
    const advice = buildExplainAdvice(mysqlPlan, null)
    expect(advice.items).toHaveLength(1)
    const item = advice.items[0]
    expect(item).toMatchObject({ code: 'mysql-full-scan', table: 'items', columns: ['order_id'], rows: 2000 })
    expect(item.ddl).toBe('CREATE INDEX `idx_items_order_id` ON `items` (`order_id`)')
    expect(advice.notes).toContain('filesort')
  })

  it('marks MySQL temporary tables', () => {
    const plan = {
      query_block: {
        using_temporary_table: true,
        table: { table_name: 'logs', access_type: 'ALL', rows_examined_per_scan: 10 }
      }
    }
    const advice = buildExplainAdvice(plan, [])
    expect(advice.items[0]).toMatchObject({ table: 'logs', columns: [], ddl: '' })
    expect(advice.notes).toContain('temporary')
  })

  it('accepts JSON string plans and detects PostgreSQL sequential scans', () => {
    const advice = buildExplainAdvice(JSON.stringify(postgresPlan), [])
    expect(advice.items).toHaveLength(1)
    expect(advice.items[0]).toMatchObject({ code: 'pg-seq-scan', table: 'orders', columns: ['status'], rows: 5000 })
    expect(advice.items[0].ddl).toBe('CREATE INDEX "idx_orders_status" ON "orders" ("status")')
  })

  it('skips small PostgreSQL sequential scans', () => {
    const plan = [{ Plan: { 'Node Type': 'Seq Scan', 'Relation Name': 'tiny', 'Plan Rows': 12 } }]
    expect(buildExplainAdvice(plan, []).items).toHaveLength(0)
  })

  it('reports SQLite full scans from query plan rows', () => {
    const rows = [
      { id: 2, parent: 0, detail: 'SCAN orders USING INDEX idx_status' },
      { id: 4, parent: 2, detail: 'SEARCH items USING INDEX idx_order (order_id=?)' }
    ]
    const advice = buildExplainAdvice(null, rows)
    expect(advice.items).toHaveLength(1)
    expect(advice.items[0]).toMatchObject({ code: 'sqlite-scan', table: 'orders' })
  })

  it('returns empty advice without plan data', () => {
    expect(buildExplainAdvice(null, null)).toEqual({ items: [], notes: [] })
    expect(buildExplainAdvice({}, [])).toEqual({ items: [], notes: [] })
  })
})
