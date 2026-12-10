import { describe, expect, it } from 'vitest'
import {
  buildTableNamespace,
  collectQualifierNames,
  matchDatabaseName,
  qualifierBefore,
  unquoteIdentifier
} from './sqlNamespace'

describe('unquoteIdentifier', () => {
  it('strips matching backticks and quotes only', () => {
    expect(unquoteIdentifier('`db`')).toBe('db')
    expect(unquoteIdentifier('"db"')).toBe('db')
    expect(unquoteIdentifier(' db ')).toBe('db')
    expect(unquoteIdentifier('`db')).toBe('`db')
  })
})

describe('collectQualifierNames', () => {
  it('collects distinct qualifiers before a dot', () => {
    // 列限定符（t1.id）也会被收集，是否属于库名由调用方用 matchDatabaseName 过滤
    expect(collectQualifierNames('SELECT * FROM dbA.t1 JOIN dbA.t2 ON t1.id = t2.id')).toEqual(['dbA', 't1', 't2'])
    expect(collectQualifierNames('SELECT * FROM `db a`.`t1`, "dbB".t2')).toEqual(['db a', 'dbB'])
  })

  it('keeps typing-in-progress qualifiers and ignores plain identifiers', () => {
    expect(collectQualifierNames('SELECT * FROM dbA.')).toEqual(['dbA'])
    expect(collectQualifierNames('SELECT id FROM users')).toEqual([])
    expect(collectQualifierNames('')).toEqual([])
  })
})

describe('matchDatabaseName', () => {
  it('resolves the real database name case-insensitively', () => {
    expect(matchDatabaseName('dba', ['dbA', 'dbB'])).toBe('dbA')
    expect(matchDatabaseName('`dbB`', ['dbA', 'dbB'])).toBe('dbB')
    expect(matchDatabaseName('public', ['dbA'])).toBe('')
    expect(matchDatabaseName('', ['dbA'])).toBe('')
  })
})

describe('qualifierBefore', () => {
  it('reads the qualifier that precedes an identifier', () => {
    const text = 'SELECT * FROM dbA.t1'
    expect(qualifierBefore(text, text.indexOf('t1'))).toBe('dbA')
  })

  it('supports quoted qualifiers and spaces around the dot', () => {
    const quoted = 'SELECT * FROM `db a` . `t1`'
    expect(qualifierBefore(quoted, quoted.indexOf('`t1`'))).toBe('db a')
  })

  it('returns empty when there is no qualifier', () => {
    expect(qualifierBefore('SELECT * FROM t1', 14)).toBe('')
    expect(qualifierBefore('', 0)).toBe('')
  })
})

describe('buildTableNamespace', () => {
  it('registers every table name without column children', () => {
    const namespace = buildTableNamespace(['orders', 'v_report'])
    expect(Object.keys(namespace)).toEqual(['orders', 'v_report'])
    expect(namespace.orders.self.label).toBe('orders')
    expect(namespace.orders.self.type).toBe('class')
    expect(namespace.orders.children).toBeUndefined()
  })

  it('skips empty names and tolerates missing input', () => {
    expect(Object.keys(buildTableNamespace(['', null, undefined]))).toEqual([])
    expect(buildTableNamespace(undefined)).toEqual({})
  })
})
