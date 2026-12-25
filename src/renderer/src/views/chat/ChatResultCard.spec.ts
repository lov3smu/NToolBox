// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import ChatResultCard from '@/views/chat/ChatResultCard.vue'

const push = vi.fn()
vi.mock('vue-router', () => ({ useRouter: () => ({ push }) }))
vi.mock('@/ipc', () => ({ openExternal: vi.fn() }))

let wrapper = null

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  push.mockReset()
})

function mountCard(metadata) {
  return mount(ChatResultCard, { props: { metadata }, attachTo: document.body })
}

describe('ChatResultCard', () => {
  it('renders multi-agent subtask statuses, outputs and summary chips', async () => {
    wrapper = mountCard({
      subtasks: [
        { id: 'research', task: '调研资料', status: 'success', output: '要点 A', durationMs: 1200 },
        { id: 'failed', task: '抓取页面', status: 'error', error: '请求超时' },
        { id: 'queued', status: 'budget' },
        { id: 'slow', task: '汇总', status: 'timeout', error: '超过截止时间' },
        null
      ],
      totalTokens: 321,
      durationMs: 2500
    })
    await nextTick()

    const card = document.querySelector('.result-card')
    expect(card?.classList.contains('is-subtasks')).toBe(true)
    expect(card?.querySelector('.result-card-title')?.textContent).toBe('子任务汇总')
    const chips = [...card.querySelectorAll('.result-card-meta span')].map((el) => el.textContent.trim())
    expect(chips).toContain('4 个子任务')
    expect(chips).toContain('1 个成功')
    expect(chips).toContain('Token 用量 321')

    const items = [...card.querySelectorAll('.result-card-subtasks li')]
    expect(items).toHaveLength(4)
    expect(items[0].classList.contains('is-success')).toBe(true)
    expect(items[0].querySelector('.subtask-index')?.textContent).toBe('#1')
    expect(items[0].querySelector('.subtask-status')?.textContent).toBe('成功')
    expect(items[0].querySelector('.subtask-task')?.textContent).toBe('调研资料')
    expect(items[0].querySelector('.subtask-output')?.textContent).toBe('要点 A')
    expect(items[0].querySelector('.subtask-duration')?.textContent).toBeTruthy()

    expect(items[1].classList.contains('is-error')).toBe(true)
    expect(items[1].querySelector('.subtask-status')?.textContent).toBe('失败')
    expect(items[1].querySelector('.subtask-error')?.textContent).toBe('请求超时')

    expect(items[2].classList.contains('is-budget')).toBe(true)
    expect(items[2].querySelector('.subtask-status')?.textContent).toBe('预算不足')
    expect(items[2].querySelector('.subtask-task')?.textContent).toBe('子智能体任务')

    expect(items[3].classList.contains('is-timeout')).toBe(true)
    expect(items[3].querySelector('.subtask-status')?.textContent).toBe('超时')
    expect(items[3].querySelector('.subtask-error')?.textContent).toBe('超过截止时间')
  })

  it('falls back to pending label for unknown subtask statuses', async () => {
    wrapper = mountCard({ subtasks: [{ task: '等待执行', status: 'running' }, { task: '未知状态' }] })
    await nextTick()
    const items = [...document.querySelectorAll('.result-card-subtasks li')]
    expect(items[0].classList.contains('is-running')).toBe(true)
    expect(items[0].querySelector('.subtask-status')?.textContent).toBe('执行中')
    expect(items[1].classList.contains('is-pending')).toBe(true)
    expect(items[1].querySelector('.subtask-status')?.textContent).toBe('未执行')
  })
})
