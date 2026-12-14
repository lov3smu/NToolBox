<template>
  <PageLayout tool-path="/plugin-modules">
    <div class="page-body plugin-modules-page">
      <section class="panel">
        <div class="panel-header">
          <span class="panel-title">{{ t('已安装的插件模块') }}</span>
          <span class="panel-hint">{{ t('由插件清单声明的模块页面，界面由宿主渲染，不执行插件渲染代码') }}</span>
        </div>
        <div class="panel-body">
          <div v-if="loading" class="plugin-modules-state">{{ t('加载中...') }}</div>
          <div v-else-if="error" class="plugin-modules-state is-error">{{ error }}</div>
          <EmptyState
            v-else-if="!entries.length"
            icon="puzzle"
            :description="t('当前没有可用的插件模块，可在扩展管理中安装带模块声明的插件。')"
          />
          <div v-else class="plugin-modules-grid">
            <article
              v-for="entry in entries"
              :key="`${entry.pluginName}:${entry.module.id}`"
              class="plugin-module-card"
            >
              <div class="plugin-module-card-head">
                <span class="plugin-module-card-icon">
                  <AppIcon name="puzzle" :size="18" />
                </span>
                <div class="plugin-module-card-heading">
                  <h3>{{ entry.module.title }}</h3>
                  <span>{{ entry.pluginName }}</span>
                </div>
              </div>
              <p v-if="entry.module.description" class="plugin-module-card-desc">
                {{ entry.module.description }}
              </p>
              <div class="plugin-module-card-footer">
                <AppButton size="sm" @click="openModule(entry)">{{ t('打开') }}</AppButton>
              </div>
            </article>
          </div>
        </div>
      </section>
    </div>
  </PageLayout>
</template>

<script setup lang="ts">
defineOptions({ name: 'PluginModules' })

import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { pluginsList } from '@/ipc'
import { t } from '@/i18n'
import { useConfig } from '@/composables'
import { isPluginModuleDisabled } from '@shared/pluginModules'
import { AppButton, AppIcon, EmptyState, PageLayout } from '@/components'

const router = useRouter()
const { config } = useConfig()
const loading = ref(true)
const error = ref('')
const plugins = ref<any[]>([])
const disabledPluginModules = computed(() =>
  Array.isArray(config.value?.app?.disabled_plugin_modules) ? config.value.app.disabled_plugin_modules : []
)

const entries = computed(() =>
  plugins.value
    .filter((plugin) => plugin?.enabled !== false)
    .flatMap((plugin) =>
      (Array.isArray(plugin?.modules) ? plugin.modules : []).map((module) => ({
        pluginName: plugin.name,
        module
      }))
    )
    .filter((entry) => !isPluginModuleDisabled(entry.pluginName, entry.module.id, disabledPluginModules.value))
)

async function loadModules() {
  loading.value = true
  error.value = ''
  try {
    const list = await pluginsList()
    plugins.value = Array.isArray(list) ? list : []
  } catch (cause) {
    error.value = cause?.message || String(cause)
  } finally {
    loading.value = false
  }
}

function openModule(entry) {
  router.push({
    path: `/plugin-module/${encodeURIComponent(entry.pluginName)}/${encodeURIComponent(entry.module.id)}`
  })
}

onMounted(() => {
  void loadModules()
})
</script>

<style scoped lang="scss">
.plugin-modules-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 12px;
}

.plugin-module-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  background: var(--surface-muted);
}

.plugin-module-card-head {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.plugin-module-card-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  flex: 0 0 auto;
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--accent-color);
}

.plugin-module-card-heading {
  min-width: 0;
}

.plugin-module-card-heading h3 {
  margin: 0;
  font-size: var(--font-size-base, 14px);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.plugin-module-card-heading span {
  display: block;
  margin-top: 2px;
  color: var(--text-tertiary);
  font-size: var(--font-size-dense);
}

.plugin-module-card-desc {
  margin: 0;
  color: var(--text-secondary);
  font-size: var(--font-size-dense);
  line-height: 1.5;
}

.plugin-module-card-footer {
  display: flex;
  justify-content: flex-end;
  margin-top: auto;
}

.plugin-modules-state {
  color: var(--text-tertiary);
  font-size: var(--font-size-dense);
}

.plugin-modules-state.is-error {
  color: var(--danger-color);
}
</style>
