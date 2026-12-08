import { nextTick, watch } from 'vue'

// 键盘导航域：↑↓ 移动、Enter 打开、Esc 关闭与 Tab 焦点圈定
export function useKeyboardNavigation({
  activeIndex,
  modalRef,
  resultsRef,
  matchedActions,
  quickText,
  quickFinding,
  openQuickTarget,
  rememberAction,
  close
}) {
  function scrollActiveIntoView() {
    nextTick(() => {
      const container = resultsRef.value
      const active = container?.querySelector('.search-result-item.active')
      if (!container || !active) return
      const containerRect = container.getBoundingClientRect()
      const activeRect = active.getBoundingClientRect()
      if (activeRect.top < containerRect.top) {
        container.scrollTop -= containerRect.top - activeRect.top
      } else if (activeRect.bottom > containerRect.bottom) {
        container.scrollTop += activeRect.bottom - containerRect.bottom
      }
    })
  }

  watch(activeIndex, scrollActiveIntoView)

  function navigateDown() {
    if (activeIndex.value < matchedActions.value.length - 1) {
      activeIndex.value++
    }
  }

  function navigateUp() {
    if (activeIndex.value > 0) {
      activeIndex.value--
    }
  }

  function selectCurrent(e) {
    if (e && e.isComposing) return
    if (quickText.value && quickFinding.value?.send) {
      openQuickTarget()
      return
    }
    const action = matchedActions.value[activeIndex.value]
    if (action) selectEntry(action)
  }

  function selectEntry(action) {
    rememberAction(action)
    action.run()
    close()
  }

  function onOverlayKeydown(event) {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      close()
      return
    }
    if (event.key !== 'Tab') return
    const root = modalRef.value
    if (!root) return
    const focusables = [
      ...root.querySelectorAll('button, input, textarea, select, a[href], [tabindex]:not([tabindex="-1"])')
    ].filter((element) => !element.disabled && element.getClientRects().length > 0)
    if (!focusables.length) return
    const first = focusables[0]
    const last = focusables[focusables.length - 1]
    const active = document.activeElement
    if (!root.contains(active)) {
      event.preventDefault()
      ;(event.shiftKey ? last : first).focus()
      return
    }
    if (event.shiftKey && active === first) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && active === last) {
      event.preventDefault()
      first.focus()
    }
  }

  return {
    scrollActiveIntoView,
    navigateDown,
    navigateUp,
    selectCurrent,
    selectEntry,
    onOverlayKeydown
  }
}
