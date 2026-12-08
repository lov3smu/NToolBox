// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import MessageDialog from '@/components/base/MessageDialog/MessageDialog.vue'

let wrapper = null

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  document.body.innerHTML = ''
})

function mountDialog(props = {}) {
  return mount(MessageDialog, {
    props: { visible: true, title: '标题', message: '内容', ...props },
    attachTo: document.body
  })
}

function actionButtons() {
  return [...document.querySelectorAll('[data-testid="message-actions"] button')]
}

describe('MessageDialog', () => {
  it('renders title/message and confirms with the primary action', async () => {
    wrapper = mountDialog()
    await nextTick()

    expect(document.querySelector('[data-testid="message-title"]').textContent).toContain('标题')
    expect(document.querySelector('[data-testid="message-text"]').textContent).toContain('内容')

    const buttons = actionButtons()
    expect(buttons).toHaveLength(1)
    buttons[0].click()
    await nextTick()

    expect(wrapper.emitted('confirm')).toHaveLength(1)
    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('renders cancel and rejects on it', async () => {
    wrapper = mountDialog({ type: 'confirm' })
    await nextTick()

    const buttons = actionButtons()
    expect(buttons).toHaveLength(2)
    buttons[0].click()
    await nextTick()

    expect(wrapper.emitted('cancel')).toHaveLength(1)
    expect(wrapper.emitted('confirm')).toBeUndefined()
    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('renders a prompt input and syncs its value', async () => {
    wrapper = mountDialog({ prompt: true, inputValue: '' })
    await nextTick()

    const input = document.querySelector('input[data-testid="message-input"]')
    expect(input).not.toBeNull()
    input.value = '任务名'
    input.dispatchEvent(new Event('input', { bubbles: true }))

    expect(wrapper.emitted('update:inputValue')[0]).toEqual(['任务名'])
  })

  it('closes on Escape but not on outside click while prompting', async () => {
    wrapper = mountDialog({ prompt: true })
    await nextTick()

    document.dispatchEvent(new globalThis.MouseEvent('pointerdown', { bubbles: true }))
    await nextTick()
    expect(wrapper.emitted('close')).toBeUndefined()

    document.dispatchEvent(new globalThis.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    await nextTick()
    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('closes on outside click for read-only dialogs', async () => {
    wrapper = mountDialog({ type: 'info' })
    await nextTick()

    document.dispatchEvent(new globalThis.MouseEvent('pointerdown', { bubbles: true }))
    await nextTick()
    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('stays hidden when visible is false', async () => {
    wrapper = mountDialog({ visible: false })
    await nextTick()
    expect(document.querySelector('[role="dialog"]')).toBeNull()
  })
})
