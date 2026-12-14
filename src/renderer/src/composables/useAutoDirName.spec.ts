import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import { useAutoDirName } from './useAutoDirName'

describe('useAutoDirName', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-14T10:00:00Z'))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('builds auto dir name from usage and tracks usage changes', async () => {
    const usage = ref('')
    const { dirName, updateDirName } = useAutoDirName(usage)
    updateDirName(true)
    expect(dirName.value).toBe('1214-脚本')

    usage.value = '修复用户表'
    await nextTick()
    expect(dirName.value).toBe('1214-修复用户表')

    usage.value = '  修复索引  '
    await nextTick()
    expect(dirName.value).toBe('1214-修复索引')

    usage.value = ''
    await nextTick()
    expect(dirName.value).toBe('1214-脚本')
  })

  it('keeps manual dir name when usage changes afterwards', async () => {
    const usage = ref('旧用途')
    const { dirName, updateDirName, markDirNameManual } = useAutoDirName(usage)
    updateDirName(true)
    expect(dirName.value).toBe('1214-旧用途')

    dirName.value = '自定义目录'
    markDirNameManual()
    usage.value = '新用途'
    await nextTick()
    expect(dirName.value).toBe('自定义目录')

    updateDirName()
    expect(dirName.value).toBe('自定义目录')
  })

  it('returns to auto mode when dir name is cleared or forced', async () => {
    const usage = ref('用途A')
    const { dirName, updateDirName, markDirNameManual } = useAutoDirName(usage)
    updateDirName(true)

    dirName.value = '自定义目录'
    markDirNameManual()
    dirName.value = ''
    usage.value = '用途B'
    await nextTick()
    expect(dirName.value).toBe('1214-用途B')

    dirName.value = '再次自定义'
    markDirNameManual()
    updateDirName(true)
    expect(dirName.value).toBe('1214-用途B')
  })
})
