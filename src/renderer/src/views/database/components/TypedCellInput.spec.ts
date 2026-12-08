// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import TypedCellInput from './TypedCellInput.vue'

afterEach(() => {
  document.body.innerHTML = ''
})

async function open(wrapper) {
  await wrapper.find('[role="button"]').trigger('click')
  await new Promise((resolve) => setTimeout(resolve, 0))
}

describe('TypedCellInput date/time columns', () => {
  it('uses the date picker and commits a database date', async () => {
    const wrapper = mount(TypedCellInput, { props: { kind: 'date', value: '2026-12-08' } })
    expect(wrapper.find('.cell-editor-date').exists()).toBe(true)
    await open(wrapper)
    const days = [...document.body.querySelectorAll('[data-date]')].filter((el) => !el.hasAttribute('disabled'))
    ;(days[0] as HTMLButtonElement).click()
    expect(wrapper.emitted('commit')?.[0]?.[0]).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it('preserves seconds when committing a time value', async () => {
    const wrapper = mount(TypedCellInput, { props: { kind: 'time', value: '09:30:45' } })
    await open(wrapper)
    ;(document.body.querySelector('[data-hour="10"]') as HTMLButtonElement).click()
    ;(document.body.querySelector('[data-minute="15"]') as HTMLButtonElement).click()
    expect(wrapper.emitted('commit')?.at(-1)?.[0]).toBe('10:15:45')
  })

  it('preserves seconds when committing a datetime value', async () => {
    const wrapper = mount(TypedCellInput, { props: { kind: 'datetime', value: '2026-12-08 09:30:45' } })
    await open(wrapper)
    ;(document.body.querySelector('[data-hour="10"]') as HTMLButtonElement).click()
    expect(wrapper.emitted('commit')?.at(-1)?.[0]).toBe('2026-12-08 10:30:45')
  })
})
