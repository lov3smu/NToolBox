import { describe, expect, it } from 'vitest'

import { buildExplainPlan } from '../src/shared/explainPlan.js'

const mysqlPlan = {
  query_block: {
    select_id: 1,
    cost_info: { query_cost: '12.50' },
    nested_loop: [
      {
        table: {
          table_name: 'orders',
          access_type: 'ref',
          key: 'idx_user',
          rows_examined_per_scan: 10,
          rows_produced_per_join: 10,
          filtered: '100.00',
          cost_info: { read_cost: '1.20', eval_cost: '0.50' }
        }
      },
      {
        table: {
          table_name: 'items',
          access_type: 'ALL',
          rows_examined_per_scan: 200,
          filtered: '10.00',
          attached_condition: '(`items`.`order_id` = `orders`.`id`)'
        }
      }
    ],
    ordering_operation: { using_filesort: true, nested_loop: [] }
  }
}

const postgresPlan = [
  {
    Plan: {
      'Node Type': 'Nested Loop',
      'Join Type': 'Inner',
      'Total Cost': 42.5,
      'Plan Rows': 12,
      Plans: [
        { 'Node Type': 'Seq Scan', 'Relation Name': 'orders', 'Plan Rows': 100, Filter: '(status = 1)' },
        { 'Node Type': 'Index Scan', 'Relation Name': 'items', 'Plan Rows': 1, 'Index Cond': '(order_id = orders.id)' }
      ]
    }
  }
]

describe('buildExplainPlan', () => {
  it('builds a MySQL query block tree', () => {
    const tree = buildExplainPlan(mysqlPlan, null)
    expect(tree.title).toBe('查询块')
    expect(tree.tag).toBe('#1')
    expect(tree.metrics).toContainEqual({ label: '代价', value: '12.50' })

    const loop = tree.children.find((node) => node.title === '嵌套循环')
    expect(loop.children).toHaveLength(2)
    expect(loop.children[0]).toMatchObject({ title: '索引访问', tag: 'orders' })
    expect(loop.children[1].title).toBe('全表扫描')
    expect(loop.children[1].metrics).toContainEqual({
      label: '过滤条件',
      value: '(`items`.`order_id` = `orders`.`id`)'
    })

    const sort = tree.children.find((node) => node.title === '排序')
    expect(sort.metrics).toContainEqual({ label: '文件排序', value: 'yes' })
  })

  it('builds a PostgreSQL plan tree', () => {
    const tree = buildExplainPlan(postgresPlan, null)
    expect(tree.children).toHaveLength(1)
    const root = tree.children[0]
    expect(root).toMatchObject({ title: 'Nested Loop', tag: '' })
    expect(root.metrics).toContainEqual({ label: '代价', value: '42.5' })
    expect(root.children.map((node) => node.title)).toEqual(['Seq Scan', 'Index Scan'])
    expect(root.children[1].tag).toBe('items')
    expect(root.children[1].metrics).toContainEqual({ label: '索引条件', value: '(order_id = orders.id)' })
  })

  it('accepts JSON string plans', () => {
    const tree = buildExplainPlan(JSON.stringify(postgresPlan), [])
    expect(tree.children[0].title).toBe('Nested Loop')
  })

  it('builds a SQLite plan tree from EXPLAIN QUERY PLAN rows', () => {
    const rows = [
      { id: 2, parent: 0, detail: 'SCAN orders USING INDEX idx_status' },
      { id: 4, parent: 2, detail: 'SEARCH items USING INDEX idx_order (order_id=?)' }
    ]
    const tree = buildExplainPlan(null, rows)
    expect(tree.title).toBe('查询计划')
    expect(tree.children).toHaveLength(1)
    expect(tree.children[0].title).toBe('SCAN orders USING INDEX idx_status')
    expect(tree.children[0].children[0].title).toBe('SEARCH items USING INDEX idx_order (order_id=?)')
  })

  it('returns null without usable plan data', () => {
    expect(buildExplainPlan(null, null)).toBeNull()
    expect(buildExplainPlan(null, [{ id: 1 }])).toBeNull()
    expect(buildExplainPlan({}, [])).toBeNull()
  })
})
