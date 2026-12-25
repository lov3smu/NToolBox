import { onBeforeUnmount, ref } from 'vue'
import { resolveActiveGroupIndex } from './dashboardGroups'

const GROUP_NAV_OFFSET = 64

// 分组导航：粘性 chip 条与工具分组滚动联动（点击跳转 + 滚动高亮）
export function useDashboardGroups() {
  const mainRef = ref<HTMLElement | null>(null)
  const activeGroup = ref(-1)
  const sections: Array<HTMLElement | null> = []
  let frame = 0

  function setGroupSection(index, el) {
    sections[index] = el || null
  }

  function sectionTop(scroller, el) {
    return el.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop
  }

  function onMainScroll() {
    if (frame) return
    frame = requestAnimationFrame(() => {
      frame = 0
      const scroller = mainRef.value
      if (!scroller) return
      const tops = sections.map((el) => (el ? sectionTop(scroller, el) : Number.POSITIVE_INFINITY))
      const remaining = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight
      activeGroup.value = resolveActiveGroupIndex(tops, scroller.scrollTop, GROUP_NAV_OFFSET, remaining <= 2)
    })
  }

  function scrollToGroup(index) {
    const el = sections[index]
    if (!el) return
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    el.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' })
  }

  onBeforeUnmount(() => {
    if (frame) cancelAnimationFrame(frame)
  })

  return { mainRef, activeGroup, setGroupSection, onMainScroll, scrollToGroup }
}
