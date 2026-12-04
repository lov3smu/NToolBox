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

function mountList(messages) {
  return mount(MessageList, {
    props: {
      messages,
      starterPrompts: [],
      formatTokens: (value) => String(value)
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
})
