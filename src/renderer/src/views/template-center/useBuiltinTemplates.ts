import { computed, reactive, ref, watch } from 'vue'
import { activityRecord } from '@/api'
import { sendResourceTo, useToast } from '@/composables'
import { visibleTools } from '@shared/navTools'
import {
  BUILTIN_TEMPLATES,
  TEMPLATE_CATEGORIES,
  collectPluginTemplates,
  extractTemplateVariables,
  fillTemplate,
  filterTemplates,
  getTemplateById
} from '@shared/templates'
import { t } from '@/i18n'
import { renderMarkdown } from '@/utils/markdown'
import { debouncedRef } from './debouncedRef'

// 内置模板：分类筛选、插件模板合并、变量填充与预览
export function useBuiltinTemplates() {
  const { showError } = useToast()

  const categories = [{ id: 'all', name: '全部' }, ...TEMPLATE_CATEGORIES]
  const plugins = ref<any[]>([])
  const templates = computed(() => [...BUILTIN_TEMPLATES, ...collectPluginTemplates(plugins.value)])
  const query = ref('')
  const category = ref('all')
  const activeId = ref(BUILTIN_TEMPLATES[0]?.id || '')

  const filteredTemplates = computed(() => filterTemplates(templates.value, query.value, category.value))
  const activeTemplate = computed(() => {
    const current = getTemplateById(templates.value, activeId.value)
    return current || filteredTemplates.value[0] || null
  })
  const activeTarget = computed(() => {
    const path = activeTemplate.value?.targetPath
    if (!path) return ''
    return visibleTools.find((tool) => tool.path === path)?.name || ''
  })

  const variableValues = reactive({})
  const variableNames = computed(() => extractTemplateVariables(activeTemplate.value?.content || ''))
  const filledContent = computed(() => fillTemplate(activeTemplate.value?.content || '', variableValues))
  const markdownPreview = computed(() => activeTemplate.value?.targetPath === '/markdown-editor')
  const previewBuiltinContent = debouncedRef(() => filledContent.value)
  const builtinPreviewHtml = computed(() => {
    const body = renderMarkdown(previewBuiltinContent.value || '')
    return `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;padding:12px;font-family:system-ui,-apple-system,sans-serif;font-size:14px;line-height:1.6;color:#1f2937;background:#fff;word-break:break-word}pre{overflow:auto;padding:8px;background:#f3f4f6;border-radius:6px}code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:13px}a{color:#2563eb}</style></head><body>${body}</body></html>`
  })

  watch(
    () => activeTemplate.value?.id,
    () => {
      for (const name of Object.keys(variableValues)) delete variableValues[name]
    }
  )

  function sendTemplate() {
    if (!activeTemplate.value?.targetPath) return
    const sent = sendResourceTo(
      { kind: 'text', text: filledContent.value, title: activeTemplate.value.name },
      activeTemplate.value.targetPath
    )
    if (!sent) {
      showError(t('该模板暂不支持发送'))
      return
    }
    activityRecord({
      kind: 'template',
      title: t(activeTemplate.value.name),
      body: t(activeTarget.value),
      refId: activeTemplate.value.id,
      route: `/template-center?mode=builtin&template=${encodeURIComponent(activeTemplate.value.id)}`
    })
  }

  return {
    categories,
    plugins,
    templates,
    query,
    category,
    activeId,
    filteredTemplates,
    activeTemplate,
    activeTarget,
    variableValues,
    variableNames,
    filledContent,
    markdownPreview,
    builtinPreviewHtml,
    sendTemplate
  }
}
