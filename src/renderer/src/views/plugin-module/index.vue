<template>
  <PageLayout :title="resolvedTitle" :subtitle="resolvedSubtitle">
    <div class="page-body plugin-module-page">
      <section class="panel">
        <div class="panel-header">
          <span class="panel-title">{{ resolvedTitle }}</span>
          <div class="plugin-module-header-actions">
            <AppButton size="sm" variant="ghost" @click="goBack">{{ t('返回插件模块') }}</AppButton>
            <AppButton size="sm" variant="ghost" :disabled="loading" @click="loadModule">
              {{ t('刷新') }}
            </AppButton>
          </div>
        </div>
        <div class="panel-body">
          <div v-if="loading" class="plugin-module-state">{{ t('加载中...') }}</div>
          <div v-else-if="error" class="plugin-module-state is-error">{{ error }}</div>
          <EmptyState
            v-else-if="!panel && !uiNodes.length"
            icon="puzzle"
            :description="
              moduleDisabled ? t('该模块已停用，可在设置 → 工具模块中重新启用。') : t('模块不存在，或所属插件已停用。')
            "
          />
          <div v-else class="plugin-module-content">
            <p v-if="moduleDescription" class="plugin-module-desc">{{ moduleDescription }}</p>
            <div v-if="panel" class="plugin-module-markdown" v-html="renderedContent" />
            <PluginModuleUi
              v-if="uiNodes.length"
              :nodes="uiNodes"
              :plugin-name="moduleInfo?.pluginName || ''"
              :allowed-skills="moduleInfo?.skills || []"
              :allowed-sandbox-actions="moduleInfo?.sandboxActions || []"
            />
          </div>
        </div>
      </section>
    </div>
  </PageLayout>
</template>

<script setup lang="ts">
defineOptions({ name: 'PluginModulePage' })

import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { getConfig, pluginsList } from '@/ipc'
import { t } from '@/i18n'
import { isPluginModuleDisabled } from '@shared/pluginModules'
import { AppButton, EmptyState, PageLayout } from '@/components'
import { renderMarkdown } from '@/utils/markdown'
import PluginModuleUi from './components/PluginModuleUi.vue'

const route = useRoute()
const router = useRouter()
const loading = ref(true)
const error = ref('')
const moduleInfo = ref<any>(null)
const panel = ref<any>(null)
const uiNodes = ref<any[]>([])
const moduleDisabled = ref(false)

const resolvedTitle = computed(() => moduleInfo.value?.module?.title || t('插件模块'))
const resolvedSubtitle = computed(() => moduleInfo.value?.pluginName || '')
const moduleDescription = computed(() => moduleInfo.value?.module?.description || '')
const renderedContent = computed(() => renderMarkdown(panel.value?.content || ''))

function goBack() {
  router.push('/plugin-modules')
}

async function loadModule() {
  const pluginName = String(route.params.plugin || '')
  const moduleId = String(route.params.module || '')
  loading.value = true
  error.value = ''
  moduleInfo.value = null
  panel.value = null
  uiNodes.value = []
  moduleDisabled.value = false
  try {
    const [list, currentConfig] = await Promise.all([pluginsList(), getConfig()])
    const plugin = (Array.isArray(list) ? list : []).find(
      (item) => item?.name === pluginName && item?.enabled !== false
    )
    const module = (Array.isArray(plugin?.modules) ? plugin.modules : []).find((item) => item?.id === moduleId)
    if (!plugin || !module) return
    if (isPluginModuleDisabled(plugin.name, module.id, currentConfig?.app?.disabled_plugin_modules || [])) {
      moduleDisabled.value = true
      return
    }
    const referencedPanel = module.panelId
      ? (Array.isArray(plugin.panels) ? plugin.panels : []).find((item) => item?.id === module.panelId)
      : null
    if (module.panelId && !referencedPanel) return
    const nodes = Array.isArray(module.ui) ? module.ui : []
    if (!module.panelId && !nodes.length) return
    moduleInfo.value = {
      pluginName: plugin.name,
      module,
      skills: Array.isArray(plugin.skills) ? plugin.skills : [],
      sandboxActions: (Array.isArray(plugin.sandbox?.actions) ? plugin.sandbox.actions : [])
        .map((action) => action?.id)
        .filter(Boolean)
    }
    uiNodes.value = nodes
    panel.value = referencedPanel
  } catch (cause) {
    error.value = cause?.message || String(cause)
  } finally {
    loading.value = false
  }
}

watch(
  () => [route.params.plugin, route.params.module],
  () => {
    void loadModule()
  }
)

onMounted(() => {
  void loadModule()
})
</script>

<style scoped lang="scss">
.plugin-module-header-actions {
  display: flex;
  gap: 6px;
}

.plugin-module-state {
  color: var(--text-tertiary);
  font-size: var(--font-size-dense);
}

.plugin-module-state.is-error {
  color: var(--danger-color);
}

.plugin-module-content {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.plugin-module-desc {
  margin: 0;
  color: var(--text-secondary);
  font-size: var(--font-size-dense);
}

.plugin-module-markdown {
  color: var(--text-primary);
  font-size: var(--font-size-base, 14px);
  line-height: 1.65;
}

.plugin-module-markdown :deep(h1),
.plugin-module-markdown :deep(h2),
.plugin-module-markdown :deep(h3),
.plugin-module-markdown :deep(h4) {
  margin: 12px 0 6px;
  font-size: var(--font-size-md);
}

.plugin-module-markdown :deep(h1:first-child),
.plugin-module-markdown :deep(h2:first-child) {
  margin-top: 0;
}

.plugin-module-markdown :deep(p) {
  margin: 8px 0;
}

.plugin-module-markdown :deep(ul),
.plugin-module-markdown :deep(ol) {
  margin: 8px 0;
  padding-left: 20px;
}

.plugin-module-markdown :deep(.code-block) {
  margin: 10px 0;
  padding: 10px 12px;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
  background: var(--surface-muted);
  overflow: auto;
}

.plugin-module-markdown :deep(.inline-code) {
  padding: 1px 4px;
  border-radius: 4px;
  background: var(--surface-muted);
  font-family: var(--font-mono);
}

.plugin-module-markdown :deep(a) {
  color: var(--accent-color);
}
</style>
