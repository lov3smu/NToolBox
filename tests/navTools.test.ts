import { describe, it, expect } from 'vitest'
import { isPinnableTool, normalizePinnedTools, PINNED_TOOLS_MAX, getToolByPath } from '../src/shared/navTools'

describe('pinned tools', () => {
  it('只接受真实工具页路径', () => {
    expect(isPinnableTool(getToolByPath('/cron'))).toBe(true)
    expect(isPinnableTool(getToolByPath('/'))).toBe(false)
    expect(isPinnableTool(getToolByPath('/settings'))).toBe(false)
    expect(isPinnableTool(getToolByPath('/market'))).toBe(false)
    expect(isPinnableTool(getToolByPath('/memory'))).toBe(true)
    expect(isPinnableTool(getToolByPath('/nope'))).toBe(false)
  })

  it('去重、过滤无效项并按上限截断', () => {
    expect(normalizePinnedTools(null)).toEqual([])
    expect(normalizePinnedTools(['/cron', '/cron', 1, '/nope', '/json-parser'])).toEqual(['/cron', '/json-parser'])
    const many = [
      '/cron',
      '/json-parser',
      '/codec',
      '/regex-tester',
      '/http-client',
      '/yaml-editor',
      '/markdown-editor',
      '/clipboard',
      '/staging'
    ]
    expect(normalizePinnedTools(many)).toHaveLength(PINNED_TOOLS_MAX)
  })
})
