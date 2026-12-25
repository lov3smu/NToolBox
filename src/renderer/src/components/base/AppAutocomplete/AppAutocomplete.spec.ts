// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import AppAutocomplete from '@/components/base/AppAutocomplete/AppAutocomplete.vue'

const OPTIONS = ['INT', 'VARCHAR(255)', 'DATETIME']

let wrapper = null

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  document.body.innerHTML = ''
})

function mountAutocomplete(props = {}) {
  return mount(AppAutocomplete, {
    props: { modelValue: '', options: OPTIONS, ...props },
    attachTo: document.body
  })
}

function panel() {
  return document.querySelector('[role="listbox"]')
}

function panelOptions() {
  return [...document.querySelectorAll('[role="listbox"] [role="option"]')]
}

describe('AppAutocomplete', () => {
  it('opens suggestions on focus and filters them by the typed value', async () => {
    wrapper = mountAutocomplete()
    expect(panel()).toBeNull()

    await wrapper.find('input').trigger('focus')
    await nextTick()
    expect(panelOptions()).toHaveLength(3)

    await wrapper.setProps({ modelValue: 'varch' })
    await nextTick()
    expect(panelOptions()).toHaveLength(1)
    expect(panelOptions()[0].textContent).toBe('VARCHAR(255)')
  })

  it('emits update:modelValue and change when a suggestion is picked', async () => {
    wrapper = mountAutocomplete()
    await wrapper.find('input').trigger('focus')
    await nextTick()

    panelOptions()[1].click()
    await nextTick()
    expect(wrapper.emitted('update:modelValue')[0]).toEqual(['VARCHAR(255)'])
    expect(wrapper.emitted('change')[0]).toEqual(['VARCHAR(255)'])
    expect(panel()).toBeNull()
  })

  it('accepts free text without forcing a suggestion', async () => {
    wrapper = mountAutocomplete({ modelValue: 'CUSTOM TYPE' })
    await wrapper.find('input').setValue('CUSTOM TYPE 2')
    expect(wrapper.emitted('update:modelValue').at(-1)).toEqual(['CUSTOM TYPE 2'])
  })

  it('supports keyboard navigation and escape', async () => {
    wrapper = mountAutocomplete()
    const input = wrapper.find('input')
    await input.trigger('focus')
    await nextTick()

    await input.trigger('keydown', { key: 'ArrowDown' })
    await input.trigger('keydown', { key: 'Enter' })
    await nextTick()
    expect(wrapper.emitted('update:modelValue')[0]).toEqual(['VARCHAR(255)'])

    await input.trigger('focus')
    await nextTick()
    expect(panel()).not.toBeNull()
    await input.trigger('keydown', { key: 'Escape' })
    await nextTick()
    expect(panel()).toBeNull()
  })

  it('closes on blur and does not open while disabled', async () => {
    wrapper = mountAutocomplete()
    const input = wrapper.find('input')
    await input.trigger('focus')
    await nextTick()
    expect(panel()).not.toBeNull()
    await input.trigger('blur')
    await nextTick()
    expect(panel()).toBeNull()

    wrapper.unmount()
    wrapper = mountAutocomplete({ disabled: true })
    await wrapper.find('input').trigger('focus')
    await nextTick()
    expect(panel()).toBeNull()
  })

  it('ignores scroll inside panel and closes on outside scroll', async () => {
    wrapper = mountAutocomplete()
    await wrapper.find('input').trigger('focus')
    await nextTick()
    const listbox = panel()
    expect(listbox).not.toBeNull()
    listbox.dispatchEvent(new Event('scroll', { bubbles: false }))
    await nextTick()
    expect(panel()).not.toBeNull()
    document.body.dispatchEvent(new Event('scroll', { bubbles: true }))
    await nextTick()
    expect(panel()).toBeNull()
  })
})
