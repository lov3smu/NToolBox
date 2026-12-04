// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import AppSelect from '@/components/base/AppSelect.vue'

const OPTIONS = [
  { value: 'alpha', label: 'Alpha' },
  { value: 'beta', label: 'Beta', description: '第二个选项' },
  { value: 'gamma', label: 'Gamma', disabled: true }
]

let wrapper = null

beforeAll(() => {
  globalThis.Element.prototype.scrollIntoView = vi.fn()
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  document.body.innerHTML = ''
})

function mountSelect(props = {}) {
  return mount(AppSelect, {
    props: { modelValue: 'alpha', options: OPTIONS, ...props },
    attachTo: document.body
  })
}

function panelOptions() {
  return [...document.querySelectorAll('.app-select-panel .app-select-option')]
}

describe('AppSelect', () => {
  it('opens the teleported panel and marks the selected option', async () => {
    wrapper = mountSelect()
    expect(document.querySelector('.app-select-panel')).toBeNull()

    await wrapper.find('.app-select-trigger').trigger('click')
    await nextTick()

    const options = panelOptions()
    expect(options).toHaveLength(3)
    expect(options[0].classList.contains('is-active')).toBe(true)
    expect(wrapper.find('.app-select-trigger').attributes('aria-expanded')).toBe('true')
  })

  it('emits update:modelValue and change when picking an enabled option', async () => {
    wrapper = mountSelect()
    await wrapper.find('.app-select-trigger').trigger('click')
    await nextTick()

    panelOptions()[1].click()
    await nextTick()

    expect(wrapper.emitted('update:modelValue')[0]).toEqual(['beta'])
    expect(wrapper.emitted('change')[0]).toEqual(['beta'])
    expect(document.querySelector('.app-select-panel')).toBeNull()
  })

  it('ignores disabled options', async () => {
    wrapper = mountSelect()
    await wrapper.find('.app-select-trigger').trigger('click')
    await nextTick()

    panelOptions()[2].click()
    await nextTick()

    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })

  it('does not open while disabled', async () => {
    wrapper = mountSelect({ disabled: true })
    await wrapper.find('.app-select-trigger').trigger('click')
    expect(document.querySelector('.app-select-panel')).toBeNull()
  })

  it('supports keyboard open, navigation and escape', async () => {
    wrapper = mountSelect({ modelValue: 'alpha' })
    const trigger = wrapper.find('.app-select-trigger')

    await trigger.trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    expect(document.querySelector('.app-select-panel')).not.toBeNull()

    await trigger.trigger('keydown', { key: 'ArrowDown' })
    await trigger.trigger('keydown', { key: 'Enter' })
    await nextTick()
    expect(wrapper.emitted('update:modelValue')[0]).toEqual(['beta'])

    await trigger.trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    expect(document.querySelector('.app-select-panel')).not.toBeNull()
    await trigger.trigger('keydown', { key: 'Escape' })
    await nextTick()
    expect(document.querySelector('.app-select-panel')).toBeNull()
  })

  it('closes when the window is scrolled away from the trigger', async () => {
    wrapper = mountSelect()
    await wrapper.find('.app-select-trigger').trigger('click')
    await nextTick()
    expect(document.querySelector('.app-select-panel')).not.toBeNull()

    window.dispatchEvent(new Event('resize'))
    await nextTick()
    expect(document.querySelector('.app-select-panel')).toBeNull()
  })
})
