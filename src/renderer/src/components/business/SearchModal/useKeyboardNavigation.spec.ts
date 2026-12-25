import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { useKeyboardNavigation } from './useKeyboardNavigation'

function setup(actions) {
  const activeIndex = ref(0)
  const pendingAction = ref(null)
  const rememberAction = vi.fn()
  const close = vi.fn()
  const navigation = useKeyboardNavigation({
    activeIndex,
    modalRef: ref(null),
    resultsRef: ref(null),
    matchedActions: ref(actions),
    quickText: ref(''),
    quickFinding: ref(null),
    openQuickTarget: vi.fn(),
    rememberAction,
    close,
    pendingAction
  })
  return {
    activeIndex,
    pendingAction,
    rememberAction,
    close,
    navigation
  }
}

describe('useKeyboardNavigation confirmation flow', () => {
  it('executes read actions immediately', () => {
    const run = vi.fn()
    const { navigation, rememberAction, close, pendingAction } = setup([{ id: 'tool:a', risk: 'read', run }])
    navigation.selectEntry({ id: 'tool:a', risk: 'read', run })
    expect(pendingAction.value).toBeNull()
    expect(run).toHaveBeenCalledTimes(1)
    expect(rememberAction).toHaveBeenCalledTimes(1)
    expect(close).toHaveBeenCalledTimes(1)
  })

  it('holds write and destructive actions in a pending preview', () => {
    const run = vi.fn()
    const { navigation, rememberAction, close, pendingAction } = setup([])
    navigation.selectEntry({ id: 'command:theme-dark', risk: 'write', run })
    expect(pendingAction.value?.id).toBe('command:theme-dark')
    expect(run).not.toHaveBeenCalled()
    expect(rememberAction).not.toHaveBeenCalled()
    expect(close).not.toHaveBeenCalled()
  })

  it('confirms pending actions with Enter and cancels them with Esc', () => {
    const run = vi.fn()
    const { navigation, pendingAction, rememberAction, close } = setup([])
    const action = { id: 'plugin:run', risk: 'destructive', run }
    navigation.selectEntry(action)
    const enterEvent = { key: 'Enter', isComposing: false }
    navigation.selectCurrent(enterEvent)
    expect(pendingAction.value).toBeNull()
    expect(run).toHaveBeenCalledTimes(1)
    expect(rememberAction).toHaveBeenCalledTimes(1)
    expect(close).toHaveBeenCalledTimes(1)

    navigation.selectEntry(action)
    const escapeEvent = {
      key: 'Escape',
      preventDefault: vi.fn(),
      stopPropagation: vi.fn()
    }
    navigation.onOverlayKeydown(escapeEvent)
    expect(pendingAction.value).toBeNull()
    expect(close).toHaveBeenCalledTimes(1)
    expect(escapeEvent.preventDefault).toHaveBeenCalled()
  })

  it('closes normally on Esc when no action is pending', () => {
    const { navigation, close } = setup([])
    navigation.onOverlayKeydown({ key: 'Escape', preventDefault: vi.fn(), stopPropagation: vi.fn() })
    expect(close).toHaveBeenCalledTimes(1)
  })
})
