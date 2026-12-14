// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import MessageList from '@/views/chat/MessageList.vue'

vi.mock('@/components', () => ({
  AppIcon: { name: 'AppIcon', template: '<span class="app-icon-stub" />' }
}))

let wrapper = null

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  document.body.innerHTML = ''
})

function buildMessages(count) {
  return Array.from({ length: count }, (_, index) => ({
    id: `m-${index}`,
    role: index % 2 === 0 ? 'user' : 'assistant',
    content: `消息 ${index}`
  }))
}

function mountList(messages, extraProps = {}) {
  return mount(MessageList, {
    props: {
      messages,
      starterPrompts: [],
      formatTokens: (value) => String(value),
      ...extraProps
    },
    global: { stubs: { ToolResultDialog: true } },
    attachTo: document.body
  })
}

function renderedMessages() {
  return [...document.querySelectorAll('.message')]
}

describe('MessageList', () => {
  it('renders only the latest window and reveals earlier messages on demand', async () => {
    const messages = buildMessages(130)
    wrapper = mountList(messages)
    await nextTick()

    expect(renderedMessages()).toHaveLength(60)
    const more = document.querySelector('.messages-more')
    expect(more?.textContent).toContain('70')
    expect(renderedMessages()[0].getAttribute('data-message-index')).toBe('70')

    more.click()
    await nextTick()
    expect(renderedMessages()).toHaveLength(120)
    expect(document.querySelector('.messages-more')?.textContent).toContain('10')

    document.querySelector('.messages-more').click()
    await nextTick()
    expect(renderedMessages()).toHaveLength(130)
    expect(document.querySelector('.messages-more')).toBeNull()
  })

  it('reveals a hidden message for question navigation while keeping absolute indexes', async () => {
    const messages = buildMessages(130)
    wrapper = mountList(messages)
    await nextTick()

    wrapper.vm.revealMessage(0)
    await nextTick()
    expect(renderedMessages()).toHaveLength(130)
    expect(renderedMessages()[0].getAttribute('data-message-index')).toBe('0')

    const editButtons = renderedMessages()[70].querySelectorAll('.message-action-btn')
    editButtons[editButtons.length - 1].click()
    await nextTick()
    expect(wrapper.emitted('edit')[0][0].index).toBe(70)
  })

  it('resets the window when a different message list is passed in', async () => {
    wrapper = mountList(buildMessages(130))
    await nextTick()
    wrapper.vm.revealMessage(0)
    await nextTick()
    expect(renderedMessages()).toHaveLength(130)

    await wrapper.setProps({ messages: buildMessages(100) })
    await nextTick()
    expect(renderedMessages()).toHaveLength(60)
    expect(document.querySelector('.messages-more')?.textContent).toContain('40')
  })

  it('offers server history loading when every locally loaded message is visible', async () => {
    wrapper = mountList(buildMessages(60), { hasMore: true })
    await nextTick()
    const loadEarlier = document.querySelector('.messages-load-earlier')
    expect(loadEarlier).not.toBeNull()
    expect(loadEarlier.textContent).toContain('加载更早消息')

    loadEarlier.click()
    await nextTick()
    expect(wrapper.emitted('load-earlier')).toHaveLength(1)

    await wrapper.setProps({ messages: buildMessages(70) })
    await nextTick()
    expect(document.querySelector('.messages-load-earlier')).toBeNull()
    expect(document.querySelector('.messages-more')?.textContent).toContain('10')
  })

  it('disables and labels the history button while an older page is loading', async () => {
    wrapper = mountList(buildMessages(60), { hasMore: true, loadingEarlier: true })
    await nextTick()
    const loadEarlier = document.querySelector('.messages-load-earlier')
    expect(loadEarlier.disabled).toBe(true)
    expect(loadEarlier.getAttribute('aria-busy')).toBe('true')
    expect(loadEarlier.textContent).toContain('正在加载更早消息...')

    loadEarlier.click()
    await nextTick()
    expect(wrapper.emitted('load-earlier')).toBeUndefined()
  })

  it('preserves the viewport when revealing earlier messages', async () => {
    wrapper = mountList(buildMessages(130))
    await nextTick()
    const container = wrapper.find('.messages-container').element
    let height = 600
    Object.defineProperty(container, 'scrollHeight', {
      configurable: true,
      get: () => height
    })
    container.scrollTop = 500

    wrapper.vm.revealEarlier()
    height = 1200
    await nextTick()

    expect(renderedMessages()).toHaveLength(120)
    expect(container.scrollTop).toBe(1100)
  })

  it('throttles streaming markdown re-renders and flushes the final content when streaming ends', async () => {
    const nowSpy = vi.spyOn(performance, 'now').mockReturnValue(1000)
    try {
      const messages = [{ id: 'a1', role: 'assistant', content: '**hello**', isStreaming: true }]
      wrapper = mountList(messages)
      await nextTick()
      const textEl = () => document.querySelector('.chat-message-text')
      expect(textEl().innerHTML).toContain('<strong>hello</strong>')
      expect(textEl().innerHTML).toContain('stream-caret')

      messages[0].content = '**hello** world'
      await wrapper.setProps({ messages: [...messages] })
      await nextTick()
      expect(textEl().innerHTML).not.toContain('world')

      nowSpy.mockReturnValue(1100)
      messages[0].content = '**hello** world!'
      await wrapper.setProps({ messages: [...messages] })
      await nextTick()
      expect(textEl().innerHTML).toContain('world!')

      const finalMessages = [{ id: 'a1', role: 'assistant', content: '**done**', isStreaming: false }]
      await wrapper.setProps({ messages: finalMessages })
      await nextTick()
      expect(textEl().innerHTML).toContain('<strong>done</strong>')
      expect(textEl().innerHTML).not.toContain('stream-caret')
    } finally {
      nowSpy.mockRestore()
    }
  })
})
