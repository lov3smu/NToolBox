// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

const api = vi.hoisted(() => ({
  openExternal: vi.fn(),
  passwordEntryDelete: vi.fn(),
  passwordEntryReveal: vi.fn(),
  passwordEntrySave: vi.fn(),
  passwordGroupDelete: vi.fn(),
  passwordGroupSave: vi.fn(),
  passwordVaultLock: vi.fn(() => Promise.resolve(true)),
  passwordVaultSetMasterPassword: vi.fn(),
  passwordVaultState: vi.fn(),
  passwordVaultUnlock: vi.fn()
}))

vi.mock('@/api', () => api)

vi.mock('@/components', () => ({
  PageLayout: {
    name: 'PageLayout',
    template: '<div class="page-layout-stub"><slot name="actions" /><slot /></div>'
  },
  MessageDialog: { name: 'MessageDialog', template: '<div class="message-dialog-stub" />' },
  PasswordGeneratorDialog: { name: 'PasswordGeneratorDialog', template: '<div class="generator-stub" />' },
  AppButton: { name: 'AppButton', template: '<button type="button"><slot /></button>' },
  AppIcon: { name: 'AppIcon', template: '<span class="app-icon-stub" />' },
  AppInput: {
    name: 'AppInput',
    props: ['modelValue'],
    emits: ['update:modelValue'],
    methods: {
      focus() {
        this.$el.focus?.()
      },
      select() {}
    },
    template: '<input :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />'
  },
  AppTextarea: { name: 'AppTextarea', props: ['modelValue'], template: '<textarea />' }
}))

import PasswordManager from '@/views/password-manager/index.vue'

let wrapper = null

const entry = {
  id: 'entry-1',
  groupId: null,
  title: 'GitHub',
  username: 'dev@example.com',
  password: 'secret',
  url: 'https://github.com',
  tags: ['work'],
  notes: '',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-02T00:00:00.000Z'
}

beforeEach(() => {
  api.passwordVaultState.mockResolvedValue({ success: true, locked: true, initialized: true })
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  vi.clearAllMocks()
  document.body.innerHTML = ''
})

async function mountLocked() {
  wrapper = mount(PasswordManager, {
    global: { directives: { 'clamp-viewport': () => {} } }
  })
  await flushPromises()
  return wrapper
}

async function submitPassword(value) {
  await wrapper.find('.vault-lock-field input').setValue(value)
  await wrapper.find('form.vault-lock-card').trigger('submit')
  await flushPromises()
}

describe('PasswordManager', () => {
  it('renders the unlock screen for an initialized locked vault', async () => {
    await mountLocked()

    expect(wrapper.text()).toContain('解锁密码保险库')
    expect(wrapper.find('form.vault-lock-card').exists()).toBe(true)
    expect(api.passwordVaultState).toHaveBeenCalledTimes(1)
  })

  it('renders the setup screen for a fresh vault', async () => {
    api.passwordVaultState.mockResolvedValue({ success: true, locked: true, initialized: false })
    await mountLocked()

    expect(wrapper.text()).toContain('设置管理密码')
  })

  it('unlocks with the master password and lists entries', async () => {
    api.passwordVaultUnlock.mockResolvedValue({ success: true, locked: false, groups: [], entries: [entry] })
    await mountLocked()

    await submitPassword('master-pass')

    expect(api.passwordVaultUnlock).toHaveBeenCalledWith('master-pass')
    expect(wrapper.text()).toContain('GitHub')
    expect(wrapper.text()).toContain('dev@example.com')
    expect(wrapper.text()).toContain('新建密码')
    expect(wrapper.find('form.vault-lock-card').exists()).toBe(false)
  })

  it('shows an error and stays locked when the password is wrong', async () => {
    api.passwordVaultUnlock.mockResolvedValue({ success: false, error: 'MASTER_PASSWORD_INCORRECT' })
    await mountLocked()

    await submitPassword('bad-pass')

    expect(wrapper.text()).toContain('管理密码错误')
    expect(wrapper.find('form.vault-lock-card').exists()).toBe(true)
  })

  it('requires a minimum length when setting the master password', async () => {
    api.passwordVaultState.mockResolvedValue({ success: true, locked: true, initialized: false })
    await mountLocked()

    await submitPassword('short')

    expect(wrapper.text()).toContain('管理密码至少需要 8 个字符')
    expect(api.passwordVaultSetMasterPassword).not.toHaveBeenCalled()
  })
})
