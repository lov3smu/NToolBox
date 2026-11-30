<template>
  <Teleport to="body">
    <div v-if="visible" class="onboard-overlay">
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

<script setup>
import { computed, onBeforeUnmount, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { patchConfig, platform } from '@/api'
import { t } from '@/i18n'
import { MARKET_PATH } from '@shared/navTools'
import AppIcon from '@/components/AppIcon.vue'
import AppButton from '@/components/AppButton.vue'
import iconUrl from '@assets/icon.png'

const props = defineProps({
  visible: {
    type: Boolean,
    default: false
  }
})

const emit = defineEmits(['close', 'search'])
const router = useRouter()

const searchKey = computed(() => (platform === 'darwin' ? '⌘K' : 'Ctrl+K'))

const actions = [
  {
    key: 'models',
    icon: 'sparkles',
    title: '模型与 API',
    desc: '配置 AI 服务商与默认模型',
    run: () => router.push({ path: '/settings', query: { tab: 'api' } })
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

<style scoped>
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
