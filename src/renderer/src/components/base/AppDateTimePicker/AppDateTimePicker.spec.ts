// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import AppDateTimePicker from './AppDateTimePicker.vue'

function open(wrapper) {
  return wrapper.find('[role="button"]').trigger('click')
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('AppDateTimePicker', () => {
  it('selects a date and emits YYYY-MM-DD', async () => {
    const wrapper = mount(AppDateTimePicker)
    await open(wrapper)
    await new Promise((resolve) => setTimeout(resolve, 0))
    const days = [...document.body.querySelectorAll('[data-date]')].filter((el) => !el.hasAttribute('disabled'))
    expect(days.length).toBeGreaterThan(0)
    ;(days[0] as HTMLButtonElement).click()
    const value = wrapper.emitted('update:modelValue')?.[0]?.[0]
    expect(value).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(wrapper.emitted('change')).toHaveLength(1)
  })

  it('selects hours and minutes in time mode', async () => {
    const wrapper = mount(AppDateTimePicker, { props: { mode: 'time' } })
    await open(wrapper)
    await new Promise((resolve) => setTimeout(resolve, 0))
    ;(document.body.querySelector('[data-hour="09"]') as HTMLButtonElement).click()
    ;(document.body.querySelector('[data-minute="30"]') as HTMLButtonElement).click()
    expect(wrapper.emitted('update:modelValue')?.at(-1)?.[0]).toBe('09:30')
  })

  it('clears the value and emits clear', async () => {
    const wrapper = mount(AppDateTimePicker, { props: { modelValue: '2026-12-08' } })
    const clear = wrapper.find('button[title="清除"]')
    await clear.trigger('click')
    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual([''])
    expect(wrapper.emitted('clear')).toHaveLength(1)
  })
})
