import { describe, it, expect, vi } from 'vitest'
import { buildUserSnippetCompletions, useSqlCompletion } from './useSqlCompletion'

describe('buildUserSnippetCompletions', () => {
  it('converts saved snippets into completions and skips empty entries', () => {
    const options = buildUserSnippetCompletions([
      { name: '慢查询', sql: 'SELECT * FROM slow_log' },
      { name: '空片段', sql: '   ' },
      { name: '', sql: 'SELECT 1' },
      null
    ])
    expect(options).toHaveLength(1)
    expect(options[0].label).toBe('慢查询')
    expect(options[0].type).toBe('text')
  })

  it('dedupes by name and respects the limit', () => {
    const list = Array.from({ length: 5 }, (_, index) => ({ name: `s${index}`, sql: `SELECT ${index}` }))
    list.push({ name: 's1', sql: 'SELECT 99' })
    expect(buildUserSnippetCompletions(list)).toHaveLength(5)
    expect(buildUserSnippetCompletions(list, 2)).toHaveLength(2)
  })

  it('tolerates non-array input', () => {
    expect(buildUserSnippetCompletions(undefined)).toEqual([])
    expect(buildUserSnippetCompletions({})).toEqual([])
  })
})

describe('useSqlCompletion', () => {
  const snippets = [{ name: '订单查询片段', sql: 'SELECT * FROM orders WHERE id = 1' }]

  function makeProps(overrides = {}) {
    return { tables: [], databases: [], schema: {}, snippets, database: '', ...overrides }
  }

  function makeContext(text) {
    return {
      explicit: false,
      matchBefore: (pattern) => {
        const match = text.match(new RegExp(pattern.source + '$'))
        return match ? { from: text.length - match[0].length, to: text.length } : null
      },
      state: { sliceDoc: (from, to) => text.slice(from, to) }
    }
  }

  it('merges user snippets into the completion options', () => {
    const { completionOptions } = useSqlCompletion(makeProps())
    expect(completionOptions.value.some((option) => option.label === '订单查询片段')).toBe(true)
  })

  it('triggers completions for Chinese input', () => {
    const { myCompletions } = useSqlCompletion(makeProps())
    const result = myCompletions(makeContext('SELECT * FROM t WHERE 订'))
    expect(result?.from).toBe('SELECT * FROM t WHERE '.length)
    expect(result.options.some((option) => option.label === '订单查询片段')).toBe(true)
  })

  it('skips custom completions right after a qualifier dot', () => {
    const { myCompletions } = useSqlCompletion(makeProps())
    expect(myCompletions(makeContext('SELECT t.co'))).toBeNull()
  })

  it('completes table names after a database qualifier', () => {
    const namespaceSchema = { value: { dbB: { t2: { self: { label: 't2' } } } } }
    const { myCompletions } = useSqlCompletion(makeProps({ databases: ['dbA', 'dbB'] }), { namespaceSchema })
    const result = myCompletions(makeContext('SELECT * FROM dbB.t'))
    expect(result?.from).toBe('SELECT * FROM dbB.'.length)
    expect(result.options.map((option) => option.label)).toEqual(['t2'])
  })

  it('completes tables of the current database after its own qualifier', () => {
    const props = makeProps({ databases: ['dbA'], database: 'dbA', tables: ['orders'] })
    const { myCompletions } = useSqlCompletion(props)
    const result = myCompletions(makeContext('SELECT * FROM dbA.o'))
    expect(result.options.map((option) => option.label)).toEqual(['orders'])
  })

  it('awaits the namespace loader before completing another database', async () => {
    const namespaceSchema = { value: {} }
    const ensureDatabaseNamespace = vi.fn(async (name) => {
      namespaceSchema.value = { [name]: { t2: { self: { label: 't2' } } } }
    })
    const { myCompletions } = useSqlCompletion(makeProps({ databases: ['dbB'] }), {
      namespaceSchema,
      ensureDatabaseNamespace
    })
    const result = await myCompletions(makeContext('SELECT * FROM dbB.'))
    expect(ensureDatabaseNamespace).toHaveBeenCalledWith('dbB')
    expect(result.options.map((option) => option.label)).toEqual(['t2'])
  })

  it('returns null when another database namespace cannot be loaded', () => {
    const { myCompletions } = useSqlCompletion(makeProps({ databases: ['dbB'] }))
    expect(myCompletions(makeContext('SELECT * FROM dbB.t'))).toBeNull()
  })
})
