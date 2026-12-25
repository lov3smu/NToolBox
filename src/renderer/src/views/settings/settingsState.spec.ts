// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { settingsStateReturnKeys } from '../../../../../tests/fixtures/settingsStateReturnKeys'
import { createSettingsState } from './settingsState'

const mocks = vi.hoisted(() => {
  const states = {
    sync: { marker: 'sync' },
    appearance: { marker: 'appearance' },
    provider: { marker: 'provider' },
    navigation: { marker: 'navigation' },
    preferences: { marker: 'preferences', platform: { current: '' } },
    actions: { marker: 'actions' },
    autoSave: { marker: 'autoSave' }
  }
  const lifecycle = {
    io: { lastAutoStart: null, lastChatModelState: '' },
    flush: vi.fn(async () => true),
    getKind: vi.fn(() => 'general'),
    start: vi.fn()
  }
  const toast = {
    showError: vi.fn(),
    showSuccess: vi.fn()
  }
  return {
    states,
    lifecycle,
    toast,
    useToast: vi.fn(() => toast),
    createLifecycle: vi.fn(() => lifecycle),
    createSyncState: vi.fn(() => states.sync),
    createAppearanceState: vi.fn(() => states.appearance),
    createProviderState: vi.fn(() => states.provider),
    createNavigationState: vi.fn(() => states.navigation),
    createPreferencesState: vi.fn(() => states.preferences),
    createActionsState: vi.fn(() => states.actions),
    createAutoSaveState: vi.fn(() => states.autoSave)
  }
})

vi.mock('@/composables', () => ({ useToast: mocks.useToast }))
vi.mock('./state/lifecycle', () => ({ createSettingsLifecycle: mocks.createLifecycle }))
vi.mock('./state/syncState', () => ({ createSyncState: mocks.createSyncState }))
vi.mock('./state/appearanceState', () => ({ createAppearanceState: mocks.createAppearanceState }))
vi.mock('./state/providerState', () => ({ createProviderState: mocks.createProviderState }))
vi.mock('./state/navigationState', () => ({ createNavigationState: mocks.createNavigationState }))
vi.mock('./state/preferencesState', () => ({ createPreferencesState: mocks.createPreferencesState }))
vi.mock('./state/actionsState', () => ({ createActionsState: mocks.createActionsState }))
vi.mock('./state/autosaveState', () => ({ createAutoSaveState: mocks.createAutoSaveState }))

describe('createSettingsState composition contract', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('keeps the public return key set and order', () => {
    const state = createSettingsState({ route: {}, router: {} })
    expect(Object.keys(state)).toEqual(settingsStateReturnKeys)
  })

  it('wires domain states through the lifecycle and model-persistence ports and starts the lifecycle', () => {
    createSettingsState({ route: {}, router: {} })

    expect(mocks.createLifecycle).toHaveBeenCalledTimes(1)
    expect(mocks.createSyncState.mock.calls[0][0].flush).toBe(mocks.lifecycle.flush)

    const navigationDeps = mocks.createNavigationState.mock.calls[0][0]
    expect(navigationDeps.flush).toBe(mocks.lifecycle.flush)
    expect(navigationDeps.getKind).toBe(mocks.lifecycle.getKind)

    expect(mocks.createActionsState.mock.calls[0][0].flushAutoSave).toBe(mocks.lifecycle.flush)
    expect(mocks.createAutoSaveState.mock.calls[0][0].io).toBe(mocks.lifecycle.io)
    expect(mocks.createProviderState).toHaveBeenCalledTimes(1)
    expect(mocks.createProviderState.mock.calls[0][0].modelPersistence).toBe(
      mocks.createAutoSaveState.mock.calls[0][0].modelPersistence
    )

    expect(mocks.lifecycle.start).toHaveBeenCalledTimes(1)
    const startDeps = mocks.lifecycle.start.mock.calls[0][0]
    expect(startDeps.platform).toBe(mocks.states.preferences.platform)
    expect(startDeps.preferencesState).toBe(mocks.states.preferences)
    expect(startDeps.appearanceState).toBe(mocks.states.appearance)
    expect(startDeps.providerState).toBe(mocks.states.provider)
    expect(startDeps.syncState).toBe(mocks.states.sync)
    expect(startDeps.navigationState).toBe(mocks.states.navigation)
    expect(startDeps.autoSaveState).toBe(mocks.states.autoSave)
    expect(startDeps.showError).toBe(mocks.toast.showError)
  })
})
