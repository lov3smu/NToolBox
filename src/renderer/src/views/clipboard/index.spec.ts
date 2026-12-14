// @vitest-environment jsdom
/* eslint-disable vue/one-component-per-file, vue/require-prop-types */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

const api = vi.hoisted(() => ({
  clipboardHistory: vi.fn(),
  onClipboardChanged: vi.fn(),
  clipboardCopy: vi.fn(),
  clipboardTogglePin: vi.fn(),
  clipboardRemove: vi.fn(),
  clipboardClear: vi.fn(),
  clipboardSetPaused: vi.fn(),
  userSnippetsLoad: vi.fn(),
  userSnippetsSave: vi.fn()
}))

const toast = vi.hoisted(() => ({
  showSuccess: vi.fn(),
  showError: vi.fn(),
  showInfo: vi.fn(),
  showWarning: vi.fn()
}))

vi.mock('@/ipc', () => api)
vi.mock('@/composables', () => ({ useToast: () => toast }))
vi.mock('@/utils/clipboard', () => ({ copyToClipboard: vi.fn(async () => true) }))

vi.mock('@/components', async () => {
  const { defineComponent, h } = await import('vue')

  const PageLayout = defineComponent({
    name: 'PageLayout',
    props: ['toolPath'],
    setup(_, { slots }) {
      return () => h('div', { class: 'page-layout-stub' }, [slots.actions?.(), slots.default?.()])
    }
  })

  const AppButton = defineComponent({
    name: 'AppButton',
    props: ['variant', 'size', 'disabled', 'type', 'icon'],
    emits: ['click'],
    setup(props, { slots, emit }) {
      return () =>
        h(
          'button',
          { type: 'button', disabled: props.disabled || undefined, onClick: (event) => emit('click', event) },
          slots.default?.()
        )
    }
  })

  const AppIcon = defineComponent({
    name: 'AppIcon',
    props: ['name'],
    setup() {
      return () => h('span', { class: 'app-icon-stub' })
    }
  })

  const AppInput = defineComponent({
    name: 'AppInput',
    props: {
      modelValue: { type: String, default: '' },
      placeholder: String,
      prefixIcon: String,
      clearable: Boolean,
      type: String,
      spellcheck: String
    },
    emits: ['update:modelValue'],
    setup(props, { emit }) {
      return () =>
        h('input', {
          value: props.modelValue,
          placeholder: props.placeholder,
          onInput: (event: Event) => emit('update:modelValue', (event.target as HTMLInputElement).value)
        })
    }
  })

  const AppTextarea = defineComponent({
    name: 'AppTextarea',
    props: ['modelValue', 'placeholder', 'spellcheck'],
    emits: ['update:modelValue'],
    setup(props, { emit }) {
      return () =>
        h('textarea', {
          value: props.modelValue,
          onInput: (event: Event) => emit('update:modelValue', (event.target as HTMLTextAreaElement).value)
        })
    }
  })

  const AppCheckbox = defineComponent({
    name: 'AppCheckbox',
    props: {
      modelValue: { default: false },
      value: { default: null },
      indeterminate: Boolean
    },
    emits: ['update:modelValue'],
    setup(props, { slots, emit }) {
      const checked = () =>
        Array.isArray(props.modelValue) ? props.modelValue.includes(props.value) : Boolean(props.modelValue)
      return () =>
        h('label', { class: 'checkbox-stub' }, [
          h('input', {
            type: 'checkbox',
            checked: checked(),
            onChange: (event: Event) => {
              const input = event.target as HTMLInputElement
              if (Array.isArray(props.modelValue)) {
                const next = input.checked
                  ? [...props.modelValue, props.value]
                  : props.modelValue.filter((item) => item !== props.value)
                emit('update:modelValue', next)
              } else {
                emit('update:modelValue', input.checked)
              }
            }
          }),
          slots.default?.()
        ])
    }
  })

  const EmptyState = defineComponent({
    name: 'EmptyState',
    props: ['icon', 'title', 'description'],
    setup(props) {
      return () => h('div', { class: 'empty-state-stub' }, props.title)
    }
  })

  const MessageDialog = defineComponent({
    name: 'MessageDialog',
    props: ['visible', 'type', 'title', 'message'],
    setup() {
      return () => h('div', { class: 'message-dialog-stub' })
    }
  })

  const SendToMenu = defineComponent({
    name: 'SendToMenu',
    props: ['visible', 'x', 'y', 'resource', 'excludePath'],
    setup() {
      return () => h('div', { class: 'send-to-menu-stub' })
    }
  })

  return { PageLayout, AppButton, AppIcon, AppInput, AppTextarea, AppCheckbox, EmptyState, MessageDialog, SendToMenu }
})

import Clipboard from './index.vue'

function makeEntries(count: number, { text }: { text?: (_index: number) => string } = {}) {
  return Array.from({ length: count }, (_, index) => ({
    id: `entry-${index}`,
    type: 'text',
    text: text ? text(index) : `entry text ${index}`,
    pinned: false,
    updatedAt: count - index
  }))
}

let wrapper: ReturnType<typeof mount> | null = null

beforeEach(() => {
  vi.clearAllMocks()
  api.clipboardHistory.mockResolvedValue({ entries: [], paused: false })
  api.onClipboardChanged.mockReturnValue(vi.fn())
  api.clipboardCopy.mockResolvedValue(true)
  api.clipboardTogglePin.mockResolvedValue(true)
  api.clipboardRemove.mockResolvedValue(true)
  api.clipboardClear.mockResolvedValue(true)
  api.clipboardSetPaused.mockResolvedValue(true)
  api.userSnippetsLoad.mockResolvedValue({ items: [] })
  api.userSnippetsSave.mockResolvedValue(true)
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  vi.clearAllMocks()
})

async function mountPage(entries: any[]) {
  api.clipboardHistory.mockResolvedValue({ entries, paused: false })
  wrapper = mount(Clipboard)
  await flushPromises()
  return wrapper
}

async function clickButton(label: string) {
  const button = wrapper!.findAll('button').find((item) => item.text().trim() === label)
  expect(button, `button "${label}"`).toBeTruthy()
  await button!.trigger('click')
  await flushPromises()
}

describe('Clipboard page long-list window', () => {
  it('renders 120 items initially and reveals more in batches', async () => {
    await mountPage(makeEntries(300))

    expect(wrapper!.findAll('.clipboard-item')).toHaveLength(120)
    expect(wrapper!.find('.clipboard-load-more').text()).toContain('显示更多（剩余 180 条）')

    await wrapper!.find('.clipboard-load-more').trigger('click')
    expect(wrapper!.findAll('.clipboard-item')).toHaveLength(240)
    expect(wrapper!.find('.clipboard-load-more').text()).toContain('显示更多（剩余 60 条）')

    await wrapper!.find('.clipboard-load-more').trigger('click')
    expect(wrapper!.findAll('.clipboard-item')).toHaveLength(300)
    expect(wrapper!.find('.clipboard-load-more').exists()).toBe(false)
  })

  it('resets the render window when the search changes', async () => {
    await mountPage(makeEntries(300, { text: (index) => (index % 3 === 0 ? `needle ${index}` : `hay ${index}`) }))
    await wrapper!.find('.clipboard-load-more').trigger('click')
    expect(wrapper!.findAll('.clipboard-item')).toHaveLength(240)

    const search = wrapper!.find('.clipboard-search')
    await search.setValue('needle')
    expect(wrapper!.findAll('.clipboard-item')).toHaveLength(100)

    await search.setValue('')
    expect(wrapper!.findAll('.clipboard-item')).toHaveLength(120)
    expect(wrapper!.find('.clipboard-load-more').text()).toContain('显示更多（剩余 180 条）')
  })

  it('select-all applies to the whole filtered result and selection survives loading more', async () => {
    await mountPage(makeEntries(300))
    await clickButton('选择')

    expect(wrapper!.find('.clipboard-bulk-scope').text()).toContain('作用于当前筛选结果的全部 300 条，包括未显示的记录')

    await wrapper!.find('.clipboard-bulk input[type="checkbox"]').setValue(true)
    await flushPromises()
    expect(wrapper!.find('.clipboard-bulk-count').text()).toContain('已选 300 项')
    expect(wrapper!.findAll('.clipboard-item')).toHaveLength(120)
    expect(wrapper!.findAll('.clipboard-item.selected')).toHaveLength(120)

    await wrapper!.find('.clipboard-load-more').trigger('click')
    await wrapper!.find('.clipboard-load-more').trigger('click')
    expect(wrapper!.findAll('.clipboard-item.selected')).toHaveLength(300)
    expect(wrapper!.find('.clipboard-bulk-count').text()).toContain('已选 300 项')

    await clickButton('批量置顶')
    expect(api.clipboardTogglePin).toHaveBeenCalledTimes(300)
    expect(api.clipboardTogglePin.mock.calls.map(([id]) => id)).toContain('entry-250')
    expect(wrapper!.find('.clipboard-bulk-count').text()).toContain('已选 300 项')
  })

  it('keeps click, Enter and Space activation and toggles selection while selecting', async () => {
    await mountPage(makeEntries(3))
    const items = wrapper!.findAll('.clipboard-item')

    await items[0].trigger('click')
    expect(api.clipboardCopy).toHaveBeenCalledWith('entry-0')

    await items[1].trigger('keydown', { key: 'Enter' })
    expect(api.clipboardCopy).toHaveBeenCalledWith('entry-1')

    await items[2].trigger('keydown', { key: ' ' })
    expect(api.clipboardCopy).toHaveBeenCalledWith('entry-2')

    await clickButton('选择')
    const copyCalls = api.clipboardCopy.mock.calls.length
    await wrapper!.find('.clipboard-item').trigger('click')
    expect(api.clipboardCopy).toHaveBeenCalledTimes(copyCalls)
    expect(wrapper!.find('.clipboard-item.selected').exists()).toBe(true)
  })
})
