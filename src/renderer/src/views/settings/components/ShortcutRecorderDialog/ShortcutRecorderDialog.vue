<template>
  <Teleport to="body">
    <div
      v-if="visible"
      v-modal-shell="{ onClose: () => emit('cancel'), closeOnOutside: false }"
      class="recorder-overlay"
    >
      <section class="recorder-dialog" role="dialog" aria-modal="true" aria-labelledby="shortcut-recorder-title">
        <header class="recorder-header">
          <div>
            <h2 id="shortcut-recorder-title">{{ t('修改快捷键') }}</h2>
            <span class="recorder-sub">{{ name }}</span>
          </div>
          <AppButton icon type="button" :title="t('关闭')" @click="emit('cancel')">
            <AppIcon name="close" :size="14" />
          </AppButton>
        </header>

        <div class="recorder-body">
          <div class="recorder-current">
            <span class="recorder-label">{{ t('当前快捷键') }}</span>
            <span v-if="currentLabel" class="recorder-key">{{ currentLabel }}</span>
            <span v-else class="recorder-empty">{{ t('未设置') }}</span>
          </div>

          <div ref="captureEl" class="recorder-capture" :class="{ 'has-value': Boolean(captured) }" tabindex="0">
            <span v-if="capturedLabel" class="capture-keys">{{ capturedLabel }}</span>
            <span v-else class="capture-hint">{{ t('按下新快捷键') }}</span>
          </div>
          <p class="recorder-note">{{ t('在输入区按下新的组合键，支持字母、F1–F12 与方向键等，Esc 取消') }}</p>
          <p v-if="errorText" class="recorder-error">{{ errorText }}</p>
        </div>

        <footer class="recorder-footer">
          <AppButton type="button" @click="emit('cancel')">{{ t('取消') }}</AppButton>
          <AppButton type="button" variant="primary" :disabled="!captured" @click="save">
            {{ t('保存快捷键') }}
          </AppButton>
        </footer>
      </section>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import type { ShortcutRecorderDialogProps, ShortcutRecorderDialogEmits } from './types'
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { captureAccelerator, formatAccelerator, parseAccelerator } from '@/utils/shortcut'
import { t } from '@/i18n'

import AppIcon from '@/components/base/AppIcon/AppIcon.vue'
import AppButton from '@/components/base/AppButton/AppButton.vue'
const props = withDefaults(defineProps<ShortcutRecorderDialogProps>(), {
  visible: false,
  name: '',
  accelerator: '',
  fallback: '',
  isMac: false,
  allowBareEnter: false
})

const emit = defineEmits<ShortcutRecorderDialogEmits>()

const captured = ref('')
const errorText = ref('')
const captureEl = ref(null)

const capturedLabel = computed(() => {
  if (!captured.value) return ''
  return formatAccelerator(captured.value, props.isMac) || captured.value
})

const currentLabel = computed(() => {
  const value = props.accelerator || props.fallback
  if (!value) return ''
  const formatted = formatAccelerator(value, props.isMac) || value
  return props.accelerator ? formatted : t('默认：{shortcut}', { shortcut: formatted })
})

function handleKeydown(event) {
  event.preventDefault()
  event.stopPropagation()
  if (event.key === 'Escape') {
    emit('cancel')
    return
  }
  const accelerator = captureAccelerator(event)
  if (!accelerator) return
  const parsed = parseAccelerator(accelerator)
  const bareEnterAllowed = Boolean(
    props.allowBareEnter && parsed?.key === 'enter' && !parsed.mod && !parsed.ctrl && !parsed.alt && !parsed.shift
  )
  if (!parsed || (!bareEnterAllowed && !parsed.mod && !parsed.ctrl && !parsed.alt)) {
    errorText.value = props.allowBareEnter
      ? t('仅 Enter 可直接使用，其他快捷键需包含 Ctrl/Cmd 或 Alt')
      : t('快捷键必须包含 Ctrl/Cmd 或 Alt')
    return
  }
  errorText.value = ''
  captured.value = accelerator
}

function save() {
  if (!captured.value) return
  emit('save', captured.value)
}

watch(
  () => props.visible,
  async (open) => {
    if (open) {
      captured.value = ''
      errorText.value = ''
      window.addEventListener('keydown', handleKeydown, true)
      await nextTick()
      captureEl.value?.focus()
    } else {
      window.removeEventListener('keydown', handleKeydown, true)
    }
  }
)

onUnmounted(() => window.removeEventListener('keydown', handleKeydown, true))
</script>

<style scoped lang="scss">
.recorder-overlay {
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

.recorder-dialog {
  display: flex;
  flex-direction: column;
  width: 460px;
  max-width: 100%;
  max-height: calc(100vh - 48px);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-lg);
  background: var(--surface);
  box-shadow: var(--shadow-lg);
  overflow: hidden;
}

.recorder-header {
  flex-shrink: 0;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 16px 18px 12px;
  border-bottom: 1px solid var(--border-color);
}

.recorder-header h2 {
  margin: 0;
  color: var(--text-primary);
  font-size: var(--font-size-md);
  font-weight: 600;
}

.recorder-sub {
  display: block;
  margin-top: 2px;
  color: var(--text-tertiary);
  font-size: var(--font-size-xs);
}

.recorder-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 16px 18px;
}

.recorder-current {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: var(--font-size-sm);
}

.recorder-label {
  color: var(--text-secondary);
}

.recorder-key {
  display: inline-flex;
  align-items: center;
  height: 24px;
  padding: 0 8px;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
  background: var(--surface-muted);
  color: var(--text-primary);
  font-family: var(--font-mono);
  font-size: var(--font-size-xs);
}

.recorder-empty {
  color: var(--text-tertiary);
  font-size: var(--font-size-xs);
}

.recorder-capture {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 92px;
  padding: 16px;
  border: 1px dashed var(--border-strong);
  border-radius: var(--radius-md);
  background: var(--surface-muted);
  outline: none;
  cursor: text;
  transition: var(--transition-fast);
}

.recorder-capture:focus {
  border-color: var(--accent-color);
  box-shadow: var(--shadow-glow);
}

.capture-hint {
  color: var(--text-tertiary);
  font-size: var(--font-size-sm);
}

.capture-keys {
  color: var(--text-primary);
  font-family: var(--font-mono);
  font-size: var(--font-size-lg);
  font-weight: 600;
  letter-spacing: 1px;
}

.recorder-note {
  margin: 0;
  color: var(--text-tertiary);
  font-size: var(--font-size-xs);
  line-height: 1.6;
}

.recorder-error {
  margin: 0;
  color: var(--error-color);
  font-size: var(--font-size-xs);
  line-height: 1.6;
}

.recorder-footer {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  padding: 12px 18px;
  border-top: 1px solid var(--border-color);
  background: var(--surface-muted);
}
</style>
