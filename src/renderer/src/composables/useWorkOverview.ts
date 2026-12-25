import { ref } from 'vue'

// 全局任务总览入口：首页、Chat 任务面板与搜索结果共用，不占路由与侧栏入口。
const visible = ref(false)
const outputId = ref('')

export function openWorkOverview() {
  outputId.value = ''
  visible.value = true
}

export function openWorkOutput(id) {
  outputId.value = String(id || '')
  visible.value = true
}

export function closeWorkOverview() {
  visible.value = false
  outputId.value = ''
}

export function useWorkOverview() {
  return {
    workVisible: visible,
    workOutputId: outputId,
    openWorkOverview,
    openWorkOutput,
    closeWorkOverview
  }
}
