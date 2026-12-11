import { describe, it, expect } from 'vitest'
import { fieldTypeLabel } from './resultFieldTypes'

describe('fieldTypeLabel', () => {
  it('maps MySQL protocol type codes to readable names', () => {
    expect(fieldTypeLabel({ name: 'id', columnType: 3 }, 'mysql')).toBe('INT')
    expect(fieldTypeLabel({ name: 'name', columnType: 253 }, 'mysql')).toBe('VAR_STRING')
    expect(fieldTypeLabel({ name: 'name', columnType: 254 }, 'mysql')).toBe('CHAR')
    expect(fieldTypeLabel({ name: 'price', columnType: 246 }, 'mysql')).toBe('DECIMAL')
    expect(fieldTypeLabel({ name: 'doc', columnType: 245 }, 'mysql')).toBe('JSON')
  })

  it('passes JDBC string types through', () => {
    expect(fieldTypeLabel({ name: 'id', columnType: 'INTEGER' }, 'jdbc')).toBe('INTEGER')
  })

  it('returns empty for engines without protocol type info', () => {
    expect(fieldTypeLabel({ name: 'id', columnType: 0 }, 'sqlite')).toBe('')
    expect(fieldTypeLabel({ name: 'id', columnType: 0 }, 'postgres')).toBe('')
  })

  it('returns empty for unknown or missing codes', () => {
    expect(fieldTypeLabel({ name: 'id', columnType: 999 }, 'mysql')).toBe('')
    expect(fieldTypeLabel({ name: 'id' }, 'mysql')).toBe('')
    expect(fieldTypeLabel(null, 'mysql')).toBe('')
  })
})
