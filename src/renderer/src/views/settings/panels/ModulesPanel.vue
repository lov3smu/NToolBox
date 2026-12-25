<template>
  <section class="setting-section">
    <div class="setting-section-head">
      <h3 class="setting-section-title">{{ t('工具模块') }}</h3>
      <span class="setting-section-desc">{{ t('核心模块始终启用') }}</span>
    </div>
    <div class="setting-section-body">
      <div class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-desc">
            {{ t('禁用后隐藏入口并停止注册该模块的后端能力；出现依赖时需先禁用依赖方。') }}
          </span>
        </div>
      </div>
    </div>
  </section>

  <section v-for="group in groups" :key="group.id" class="setting-section">
    <div class="setting-section-head">
      <h3 class="setting-section-title">{{ t(group.label) }}</h3>
    </div>
    <div class="setting-section-body">
      <div v-for="module in group.modules" :key="module.id" class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ t(module.name) }}</span>
          <span class="setting-row-desc">{{ t(module.description) }}</span>
          <span v-if="dependenciesLabel(module)" class="setting-row-desc">
            {{ dependenciesLabel(module) }}
          </span>
          <span v-if="dependentsLabel(module)" class="setting-row-desc">
            {{ dependentsLabel(module) }}
          </span>
        </div>
        <div class="setting-row-control">
          <AppSwitch
            :model-value="isEnabled(module.id)"
            :disabled="busyId === module.id"
            :aria-label="t(module.name)"
            @update:model-value="(value) => toggle(module, value)"
          />
        </div>
      </div>
    </div>
  </section>

  <section class="setting-section">
    <div class="setting-section-head">
      <h3 class="setting-section-title">{{ t('插件模块') }}</h3>
      <span class="setting-section-desc">{{ t('由已启用的插件声明，可单独停用入口与页面。') }}</span>
    </div>
    <div class="setting-section-body">
      <div v-if="!pluginModules.length" class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-desc">{{ t('当前没有可用的插件模块。') }}</span>
        </div>
      </div>
      <div v-for="entry in pluginModules" :key="entry.key" class="setting-row">
        <div class="setting-row-text">
          <span class="setting-row-label">{{ entry.module.title }}</span>
          <span class="setting-row-desc">{{ entry.pluginName }}</span>
          <span v-if="entry.module.description" class="setting-row-desc">{{ entry.module.description }}</span>
        </div>
        <div class="setting-row-control">
          <AppSwitch
            :model-value="!disabledPluginModules.includes(entry.key)"
            :disabled="busyPluginKey === entry.key"
            :aria-label="entry.module.title"
            @update:model-value="(value) => togglePluginModule(entry, value)"
          />
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { patchConfig, pluginsList } from '@/ipc'
import { t } from '@/i18n'
import { useConfig, useToast } from '@/composables'
import { MENU_GROUP_LABELS, MENU_GROUP_ORDER } from '@shared/navTools'
import { getDependentToolModules, getToolModuleById, listToolModules } from '@shared/toolModules/index.js'
import { normalizeDisabledPluginModules, pluginModuleKey } from '@shared/pluginModules'
import { AppSwitch } from '@/components'

const { config } = useConfig()
const { showError, showSuccess, showWarning } = useToast()

const disabledIds = ref<string[]>([])
const busyId = ref('')
const plugins = ref<any[]>([])
const disabledPluginModules = ref<string[]>([])
const busyPluginKey = ref('')

watch(
  () => config.value?.app?.disabled_modules,
  (value) => {
    disabledIds.value = Array.isArray(value) ? value.filter((id) => typeof id === 'string') : []
  },
  { immediate: true }
)

const modules = computed(() => listToolModules().filter((module) => !module.core))

const pluginModules = computed(() =>
  plugins.value
    .filter((plugin) => plugin?.enabled !== false)
    .flatMap((plugin) =>
      (Array.isArray(plugin?.modules) ? plugin.modules : []).map((module) => ({
        key: pluginModuleKey(plugin.name, module.id),
        pluginName: plugin.name,
        module
      }))
    )
)

watch(
  () => config.value?.app?.disabled_plugin_modules,
  (value) => {
    disabledPluginModules.value = normalizeDisabledPluginModules(value)
  },
  { immediate: true }
)

async function loadPluginModules() {
  try {
    const list = await pluginsList()
    plugins.value = Array.isArray(list) ? list : []
  } catch {
    plugins.value = []
  }
}

async function togglePluginModule(entry, enabled: boolean) {
  if (busyPluginKey.value) return
  const next = new Set(disabledPluginModules.value)
  if (enabled) next.delete(entry.key)
  else next.add(entry.key)
  busyPluginKey.value = entry.key
  const ok = await patchConfig({ app: { disabled_plugin_modules: [...next] } })
  busyPluginKey.value = ''
  if (!ok) {
    showError(t('模块保存失败'))
    return
  }
  disabledPluginModules.value = [...next]
  showSuccess(t(enabled ? '已启用模块：{name}' : '已禁用模块：{name}', { name: entry.module.title }))
}

onMounted(() => {
  void loadPluginModules()
})

const groups = computed(() =>
  MENU_GROUP_ORDER.filter((group) => group !== 'extensions' && group !== 'settings')
    .map((id) => ({
      id,
      label: MENU_GROUP_LABELS[id],
      modules: modules.value.filter((module) => module.menuGroup === id)
    }))
    .filter((group) => group.modules.length > 0)
)

function isEnabled(id: string) {
  return !disabledIds.value.includes(id)
}

function moduleName(id: string) {
  const module = getToolModuleById(id)
  return module ? t(module.name) : id
}

function dependenciesLabel(module) {
  const dependencies = module.dependencies || []
  if (!dependencies.length) return ''
  return t('依赖：{deps}', { deps: dependencies.map((id) => moduleName(id)).join('、') })
}

function dependentsLabel(module) {
  const dependents = getDependentToolModules(module.id)
  if (!dependents.length) return ''
  return t('被以下模块依赖：{deps}', { deps: dependents.map((item) => t(item.name)).join('、') })
}

function enableDependencies(module, disabled: Set<string>) {
  const stack = [module]
  while (stack.length) {
    const current = stack.pop()
    for (const dependency of current?.dependencies || []) {
      if (!disabled.has(dependency)) continue
      disabled.delete(dependency)
      const dependencyModule = getToolModuleById(dependency)
      if (dependencyModule) stack.push(dependencyModule)
    }
  }
}

async function toggle(module, enabled: boolean) {
  if (busyId.value) return
  const next = new Set(disabledIds.value)
  if (enabled) {
    next.delete(module.id)
    enableDependencies(module, next)
  } else {
    const blocked = getDependentToolModules(module.id).filter((item) => !next.has(item.id))
    if (blocked.length) {
      showWarning(t('请先禁用依赖该模块的模块：{deps}', { deps: blocked.map((item) => t(item.name)).join('、') }))
      return
    }
    next.add(module.id)
  }
  busyId.value = module.id
  const ok = await patchConfig({ app: { disabled_modules: [...next] } })
  busyId.value = ''
  if (!ok) {
    showError(t('模块保存失败'))
    return
  }
  disabledIds.value = [...next]
  showSuccess(t(enabled ? '已启用模块：{name}' : '已禁用模块：{name}', { name: t(module.name) }))
}
</script>
