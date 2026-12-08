import { computed, ref } from 'vue'
import { MODE_NAMES } from './templateCenterData'

// 模式切换：内置 / 团队 SQL / 邮件，切换时按需初始化对应数据并同步路由
export function useTemplateMode({
  route,
  router,
  sqlLoaded,
  loadSqlTemplates,
  ensureEmailReady,
  flushEmailLocalDraft
}) {
  const mode = ref('builtin')
  const currentModeName = computed(() => MODE_NAMES[mode.value])

  function applyMode(next) {
    if (!MODE_NAMES[next] || mode.value === next) return
    if (mode.value === 'email') flushEmailLocalDraft()
    mode.value = next
    if (next === 'sql' && !sqlLoaded.value) loadSqlTemplates()
    if (next === 'email') ensureEmailReady()
  }

  function switchMode(next) {
    if (!MODE_NAMES[next] || mode.value === next) return
    applyMode(next)
    const query = { ...route.query, mode: next }
    delete query.template
    router.replace({ path: route.path, query })
  }

  return { mode, currentModeName, applyMode, switchMode }
}
