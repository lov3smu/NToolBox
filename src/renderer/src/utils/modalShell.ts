import type { Directive } from 'vue'

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

// 下拉/浮层由控件自身 Teleport 到 body，点击它们仍属于弹窗内交互
const FLOATING_LAYER = '[data-floating-layer], .setting-model-panel'

export interface ModalOptions {
  onClose?: () => void
  closeOnEsc?: boolean
  closeOnOutside?: boolean
  dialog?: HTMLElement | null
}

interface ModalRecord {
  overlay: HTMLElement
  node: HTMLElement | null
  onClose?: () => void
  closeOnEsc: boolean
  closeOnOutside: boolean
  restore: Element | null
}

const stack: ModalRecord[] = []
let previousOverflow = ''

function focusables(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (node) => node.offsetParent !== null || node === document.activeElement
  )
}

function targetElement(event: Event): Element | null {
  return event.target instanceof Element ? event.target : null
}

function onKeydown(event: KeyboardEvent) {
  const record = stack[stack.length - 1]
  if (!record) return
  if (event.key === 'Escape' && record.closeOnEsc) {
    // 浮层（下拉/颜色面板）自己处理 Esc，不让外层弹窗一并关闭
    if (targetElement(event)?.closest(FLOATING_LAYER)) return
    event.preventDefault()
    event.stopPropagation()
    record.onClose?.()
    return
  }
  if (event.key !== 'Tab' || !record.node) return
  const items = focusables(record.node)
  if (!items.length) {
    event.preventDefault()
    record.node.focus({ preventScroll: true })
    return
  }
  const first = items[0]
  const last = items[items.length - 1]
  const active = document.activeElement
  if (event.shiftKey && (active === first || !record.node.contains(active))) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && active === last) {
    event.preventDefault()
    first.focus()
  }
}

function onPointerDown(event: PointerEvent) {
  const record = stack[stack.length - 1]
  if (!record || !record.closeOnOutside) return
  if (record.node?.contains(event.target as Node)) return
  if (targetElement(event)?.closest(FLOATING_LAYER)) return
  record.onClose?.()
}

function teardown() {
  document.removeEventListener('keydown', onKeydown, true)
  document.removeEventListener('pointerdown', onPointerDown, true)
  document.body.style.overflow = previousOverflow
  previousOverflow = ''
}

/**
 * Activates modal semantics on an overlay element: aria attributes, scroll lock,
 * Escape / outside dismissal, focus trap and focus restore. Returns a cleanup.
 */
export function activateModal(overlay: HTMLElement | null, options: ModalOptions = {}) {
  if (!overlay) return () => {}
  const { onClose, closeOnEsc = true, closeOnOutside = true, dialog } = options
  const node =
    dialog ||
    overlay.querySelector<HTMLElement>('[role="dialog"], .message-dialog, .dialog') ||
    (overlay.firstElementChild as HTMLElement | null)
  const record: ModalRecord = {
    overlay,
    node,
    onClose,
    closeOnEsc,
    closeOnOutside,
    restore: document.activeElement
  }
  if (node) {
    if (!node.hasAttribute('role')) node.setAttribute('role', 'dialog')
    node.setAttribute('aria-modal', 'true')
    if (!node.hasAttribute('tabindex')) node.setAttribute('tabindex', '-1')
  }
  if (!stack.length) {
    previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    document.addEventListener('keydown', onKeydown, true)
    document.addEventListener('pointerdown', onPointerDown, true)
  }
  stack.push(record)
  if (node && !node.contains(document.activeElement)) node.focus({ preventScroll: true })
  return () => deactivate(record)
}

const directiveCleanups = new WeakMap<HTMLElement, () => void>()

export const modalShellDirective: Directive<HTMLElement, ModalOptions | (() => void) | undefined> = {
  mounted(el, binding) {
    const value = binding.value
    const options: ModalOptions = typeof value === 'function' ? { onClose: value } : value || {}
    directiveCleanups.set(el, activateModal(el, options))
  },
  beforeUnmount(el) {
    directiveCleanups.get(el)?.()
    directiveCleanups.delete(el)
  }
}

function deactivate(record: ModalRecord) {
  const index = stack.indexOf(record)
  if (index === -1) return
  stack.splice(index, 1)
  if (!stack.length) teardown()
  const restore = record.restore
  if (restore && typeof (restore as HTMLElement).focus === 'function' && restore.isConnected) {
    ;(restore as HTMLElement).focus({ preventScroll: true })
  }
}
