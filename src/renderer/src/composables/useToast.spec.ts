import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useToast } from '@/composables/useToast'

describe('useToast queue', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    useToast().hideToast()
  })

  afterEach(() => {
    useToast().hideToast()
    vi.useRealTimers()
  })

  it('shows queued toasts sequentially', () => {
    const { toastVisible, toastMessage, toastType, showSuccess, showError } = useToast()
    showSuccess('first')
    showError('second')
    expect(toastVisible.value).toBe(true)
    expect(toastMessage.value).toBe('first')
    expect(toastType.value).toBe('success')

    vi.advanceTimersByTime(2000)
    expect(toastMessage.value).toBe('second')
    expect(toastType.value).toBe('error')

    vi.advanceTimersByTime(3000)
    expect(toastVisible.value).toBe(false)
  })

  it('replaces a loading toast immediately', () => {
    const { toastMessage, showLoading, showSuccess } = useToast()
    showLoading('saving')
    expect(toastMessage.value).toBe('saving')
    showSuccess('saved')
    expect(toastMessage.value).toBe('saved')
  })

  it('restarts the timer when the same toast repeats', () => {
    const { toastVisible, toastMessage, showSuccess } = useToast()
    showSuccess('repeat')
    vi.advanceTimersByTime(1500)
    showSuccess('repeat')
    vi.advanceTimersByTime(1500)
    expect(toastVisible.value).toBe(true)
    expect(toastMessage.value).toBe('repeat')
    vi.advanceTimersByTime(500)
    expect(toastVisible.value).toBe(false)
  })

  it('caps the queue length', () => {
    const { toastMessage, showSuccess } = useToast()
    showSuccess('base')
    for (let index = 0; index < 10; index += 1) showSuccess(`item-${index}`)
    vi.advanceTimersByTime(2000)
    expect(toastMessage.value).toBe('item-5')
  })
})
