<template>
  <Teleport to="body">
    <div v-if="visible" v-modal-shell="{ onClose: skip }" class="onboard-overlay">
      <section class="onboard-dialog" role="dialog" aria-modal="true" aria-labelledby="onboard-title">
        <header class="onboard-header">
          <span id="onboard-title" class="onboard-brand">NToolBox</span>
          <button type="button" class="onboard-close" :aria-label="t('跳过引导')" @click="skip">
            <AppIcon name="close" />
          </button>
        </header>

        <div class="onboard-body">
          <img :src="iconUrl" alt="NToolBox" class="onboard-logo" />
          <h2 class="onboard-title">{{ t('欢迎使用 NToolBox') }}</h2>
          <p class="onboard-desc">
            {{ t('一站式开发与内容工具箱。先完成几项准备，之后随时可以在设置里调整。') }}
          </p>

          <div class="onboard-grid">
            <button v-for="item in actions" :key="item.key" type="button" class="onboard-card" @click="run(item)">
              <span class="onboard-card-icon">
                <AppIcon :name="item.icon" :size="18" />
              </span>
              <span class="onboard-card-text">
                <span class="onboard-card-title">{{ t(item.title) }}</span>
                <span class="onboard-card-desc">{{ t(item.desc) }}</span>
              </span>
            </button>
          </div>

          <div class="onboard-local">
            <div class="onboard-local-head">
              <span class="onboard-local-title">
                <AppIcon name="bot" :size="14" />
                {{ t('本地模型') }}
              </span>
              <AppButton type="button" size="xs" :disabled="localDetecting" @click="detectLocal">
                {{ localDetecting ? t('检测中...') : t('一键检测') }}
              </AppButton>
            </div>
            <p class="onboard-local-desc">
              {{ t('自动检测本机运行的 Ollama 或 LM Studio，一键切换为离线模型。') }}
            </p>
            <div v-if="availableLocalProviders.length" class="onboard-local-list">
              <button
                v-for="item in availableLocalProviders"
                :key="item.type"
                type="button"
                class="onboard-local-item"
                :disabled="localApplying === item.type"
                @click="useLocalProvider(item)"
              >
                <span class="onboard-local-name">{{ item.name }}</span>
                <span class="onboard-local-meta">{{ item.models[0] }}</span>
              </button>
            </div>
            <p v-if="localMessage" class="onboard-local-message">{{ localMessage }}</p>
          </div>

          <div class="onboard-scenarios">
            <span class="onboard-scenarios-label">{{ t('按场景准备（自动固定常用工具）') }}</span>
            <div class="onboard-chips">
              <button
                v-for="item in scenarios"
                :key="item.key"
                type="button"
                class="onboard-chip"
                :title="t(item.desc)"
                @click="runScenario(item)"
              >
                <AppIcon :name="item.icon" :size="14" />
                <span>{{ t(item.label) }}</span>
              </button>
            </div>
          </div>

          <p class="onboard-hint">{{ t('随时按 {p0} 打开全局搜索，查找任意工具或设置。', { p0: searchKey }) }}</p>
        </div>

        <footer class="onboard-footer">
          <AppButton type="button" size="sm" @click="skip">{{ t('跳过引导') }}</AppButton>
          <AppButton type="button" variant="primary" size="sm" @click="finish">{{ t('开始使用') }}</AppButton>
        </footer>
      </section>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import type { OnboardingDialogProps, OnboardingDialogEmits } from './types'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { aiDetectLocalModels, getConfig, openSettings, patchConfig, platform } from '@/ipc'
import { t } from '@/i18n'
import { MARKET_PATH, normalizePinnedTools } from '@shared/navTools'
import AppIcon from '@/components/base/AppIcon/AppIcon.vue'
import AppButton from '@/components/base/AppButton/AppButton.vue'
import iconUrl from '@resources/icon.png'

const props = withDefaults(defineProps<OnboardingDialogProps>(), {
  visible: false
})

const emit = defineEmits<OnboardingDialogEmits>()
const router = useRouter()

const searchKey = computed(() => (platform === 'darwin' ? '⌘K' : 'Ctrl+K'))

const localProviders = ref([])
const localDetecting = ref(false)
const localApplying = ref('')
const localMessage = ref('')

const availableLocalProviders = computed(() => localProviders.value.filter((item) => item?.available && item?.type))

async function detectLocal() {
  if (localDetecting.value) return
  localDetecting.value = true
  localMessage.value = ''
  try {
    const result = await aiDetectLocalModels()
    localProviders.value = Array.isArray(result?.providers) ? result.providers : []
    const available = availableLocalProviders.value.length
    if (!result?.success) localMessage.value = t('本地模型检测失败')
    else if (!available) localMessage.value = t('未检测到本地模型服务，请先启动 Ollama 或 LM Studio')
  } catch {
    localMessage.value = t('本地模型检测失败')
  } finally {
    localDetecting.value = false
  }
}

async function useLocalProvider(provider) {
  if (!provider?.available || localApplying.value) return
  localApplying.value = provider.type
  const model = Array.isArray(provider.models) ? provider.models[0] || '' : ''
  const payload = { ai: { provider: provider.type } }
  try {
    if (model) {
      const config = await getConfig()
      const entry = config?.ai?.models?.[provider.type]
      const models = Array.isArray(entry?.models) ? [...entry.models] : []
      if (!models.some((item) => item?.id === model)) models.push({ id: model, name: model })
      ;(payload.ai as any).models = { [provider.type]: { default: model, models } }
    }
    const ok = await patchConfig(payload)
    if (!ok) localMessage.value = t('本地模型设置失败')
    else if (model) localMessage.value = t('已切换到本地模型 {p0}（{p1}）', { p0: provider.name, p1: model })
    else localMessage.value = t('已切换到本地模型 {p0}，请先在服务中下载一个模型', { p0: provider.name })
  } catch {
    localMessage.value = t('本地模型设置失败')
  } finally {
    localApplying.value = ''
  }
}

watch(
  () => props.visible,
  (visible) => {
    if (!visible) return
    localProviders.value = []
    localMessage.value = ''
    detectLocal()
  },
  { immediate: true }
)

const actions = [
  {
    key: 'models',
    icon: 'sparkles',
    title: '模型与 API',
    desc: '配置 AI 服务商与默认模型',
    run: () => openSettings('api')
  },
  {
    key: 'database',
    icon: 'database',
    title: '数据库客户端',
    desc: '连接 MySQL、PostgreSQL 与 SQLite',
    run: () => router.push('/database')
  },
  {
    key: 'extensions',
    icon: 'puzzle',
    title: '扩展与连接器',
    desc: '安装插件、技能与 MCP 连接器',
    run: () => router.push(MARKET_PATH)
  },
  {
    key: 'search',
    icon: 'search',
    title: '全局搜索',
    desc: '通过快捷键快速找到工具与设置',
    run: () => emit('search')
  }
]

async function persistDone() {
  await patchConfig({ app: { onboarding_done: true } })
}

const scenarios = [
  {
    key: 'sql',
    icon: 'database',
    label: '写 SQL',
    desc: '固定数据库客户端与 SQL 生成器',
    paths: ['/database', '/sql-generator'],
    primary: '/database'
  },
  {
    key: 'api',
    icon: 'globe',
    label: '调接口',
    desc: '固定接口调试与 JSON 解析',
    paths: ['/http-client', '/json-parser'],
    primary: '/http-client'
  },
  {
    key: 'text',
    icon: 'file-text',
    label: '处理文本',
    desc: '固定文本工具箱与 Recipe 链',
    paths: ['/text-toolbox', '/recipes'],
    primary: '/text-toolbox'
  },
  {
    key: 'ai',
    icon: 'sparkles',
    label: 'AI 助手',
    desc: '固定 AI 对话助手',
    paths: ['/chat'],
    primary: '/chat'
  }
]

async function runScenario(scenario) {
  try {
    const config = await getConfig()
    const pinned = normalizePinnedTools([...(config?.app?.pinned_tools || []), ...scenario.paths])
    await patchConfig({ app: { onboarding_done: true, pinned_tools: pinned } })
  } catch {
    await persistDone()
  }
  emit('close')
  router.push(scenario.primary)
}

function finish() {
  persistDone()
  emit('close')
}

function skip() {
  persistDone()
  emit('close')
}

function run(item) {
  persistDone()
  emit('close')
  item.run()
}

function onKeydown(event) {
  if (event.key === 'Escape' && props.visible) skip()
}

onMounted(() => document.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => document.removeEventListener('keydown', onKeydown))
</script>

<style scoped lang="scss">
.onboard-overlay {
  position: fixed;
  inset: 0;
  z-index: 9999;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: var(--overlay-bg);
  backdrop-filter: blur(4px);
  -webkit-backdrop-filter: blur(4px);
}

.onboard-dialog {
  display: flex;
  flex-direction: column;
  width: 560px;
  max-width: calc(100vw - 32px);
  max-height: calc(100vh - 48px);
  overflow: hidden;
  animation: onboard-dialog-in var(--motion-panel) var(--motion-ease);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-lg);
  background: var(--surface);
  color: var(--text-primary);
  box-shadow: var(--shadow-lg);
}

.onboard-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 12px 16px 0;
}

.onboard-brand {
  font-size: var(--font-size-sm);
  font-weight: 650;
  letter-spacing: 0.4px;
  color: var(--text-tertiary);
}

.onboard-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  flex-shrink: 0;
  padding: 0;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-tertiary);
  cursor: pointer;
  transition: var(--transition-fast);
}

.onboard-close:hover {
  background: var(--surface-hover);
  color: var(--text-primary);
}

.onboard-close :deep(svg) {
  width: var(--icon-size-2xs);
  height: var(--icon-size-2xs);
}

.onboard-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 4px 24px 20px;
  text-align: center;
}

.onboard-logo {
  width: 56px;
  height: 56px;
  margin-bottom: 10px;
  border-radius: var(--radius-md);
  object-fit: contain;
}

.onboard-title {
  margin: 0;
  font-size: var(--font-size-lg);
  font-weight: 700;
  letter-spacing: 0.2px;
}

.onboard-desc {
  margin: 8px auto 0;
  max-width: 400px;
  color: var(--text-secondary);
  font-size: var(--font-size-sm);
  line-height: 1.65;
}

.onboard-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  margin-top: 20px;
  text-align: left;
}

.onboard-card {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  background: var(--surface-muted);
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: var(--transition-fast);
}

.onboard-card:hover {
  border-color: var(--accent-color);
  background: var(--surface-hover);
}

.onboard-card:focus-visible {
  outline: 2px solid var(--accent-color);
  outline-offset: 1px;
}

.onboard-card-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  flex-shrink: 0;
  border-radius: var(--radius-sm);
  background: rgba(var(--accent-rgb), 0.12);
  color: var(--accent-color);
}

.onboard-card-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.onboard-card-title {
  font-size: var(--font-size-base);
  font-weight: 600;
  line-height: 1.4;
}

.onboard-card-desc {
  color: var(--text-tertiary);
  font-size: var(--font-size-xs);
  line-height: 1.5;
}

.onboard-hint {
  margin: 16px 0 0;
  color: var(--text-tertiary);
  font-size: var(--font-size-xs);
}

.onboard-local {
  margin-top: 16px;
  padding: 12px;
  border: 1px dashed var(--border-color);
  border-radius: var(--radius-md);
  text-align: left;
}

.onboard-local-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.onboard-local-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: var(--font-size-sm);
  font-weight: 600;
}

.onboard-local-desc {
  margin: 4px 0 0;
  color: var(--text-tertiary);
  font-size: var(--font-size-xs);
  line-height: 1.5;
}

.onboard-local-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 10px;
}

.onboard-local-item {
  display: inline-flex;
  align-items: baseline;
  gap: 8px;
  padding: 6px 10px;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--text-primary);
  font: inherit;
  cursor: pointer;
  transition: var(--transition-fast);
}

.onboard-local-item:hover:not(:disabled) {
  border-color: var(--accent-color);
  color: var(--accent-color);
}

.onboard-local-item:disabled {
  cursor: default;
  opacity: 0.6;
}

.onboard-local-name {
  font-size: var(--font-size-sm);
  font-weight: 600;
}

.onboard-local-meta {
  color: var(--text-tertiary);
  font-size: var(--font-size-xs);
}

.onboard-local-message {
  margin: 8px 0 0;
  color: var(--text-secondary);
  font-size: var(--font-size-xs);
}

.onboard-scenarios {
  margin-top: 16px;
  text-align: left;
}

.onboard-scenarios-label {
  display: block;
  margin-bottom: 6px;
  color: var(--text-tertiary);
  font-size: var(--font-size-xs);
}

.onboard-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.onboard-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: var(--control-height-sm);
  padding: 0 10px;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--text-secondary);
  font: inherit;
  font-size: var(--font-size-xs);
  cursor: pointer;
  transition: var(--transition-fast);
}

.onboard-chip:hover {
  border-color: var(--accent-color);
  background: var(--surface-hover);
  color: var(--accent-color);
}

.onboard-chip:focus-visible {
  outline: 2px solid var(--accent-color);
  outline-offset: 1px;
}

.onboard-footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  padding: 14px 24px;
  border-top: 1px solid var(--border-color);
}

@keyframes onboard-dialog-in {
  from {
    transform: scale(0.97) translateY(4px);
    opacity: 0.85;
  }
}

@media (prefers-reduced-motion: reduce) {
  .onboard-dialog {
    animation: none;
  }
}

@media (max-width: 640px) {
  .onboard-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
