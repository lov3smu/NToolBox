import { describe, it, expect } from 'vitest'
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

  function makeProps() {
    return { tables: [], databases: [], schema: {}, snippets }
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
})
