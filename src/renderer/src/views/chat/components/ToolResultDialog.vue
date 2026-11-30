<template>
  <Teleport to="body">
    <div v-if="visible" v-modal-shell="close" class="tool-result-overlay">
      <section class="tool-result-dialog" role="dialog" aria-modal="true" aria-labelledby="tool-result-title">
        <header class="tool-result-header">
          <div>
            <h2 id="tool-result-title">{{ t('完整工具结果') }}</h2>
            <span v-if="totalChars" class="tool-result-sub">{{ t('共 {count} 字符', { count: totalChars }) }}</span>
          </div>
          <div class="tool-result-actions">
            <CopyButton :text="content" size="sm" :disabled="!content" />
            <AppButton type="button" icon :title="t('关闭')" @click="close">
              <AppIcon name="close" :size="14" />
            </AppButton>
          </div>
        </header>
        <div class="tool-result-body">
          <span v-if="loading && !content" class="tool-result-hint">{{ t('加载中…') }}</span>
          <span v-else-if="error" class="tool-result-hint is-error">{{ error }}</span>
          <pre v-else class="tool-result-text">{{ content }}</pre>
        </div>
        <footer class="tool-result-footer">
          <AppButton v-if="hasMore" type="button" :disabled="loading" @click="loadMore">
            {{ loading ? t('加载中…') : t('加载更多') }}
          </AppButton>
          <AppButton type="button" variant="primary" @click="close">{{ t('关闭') }}</AppButton>
        </footer>
      </section>
    </div>
  </Teleport>
</template>

<script setup>
import { ref, watch } from 'vue'
import { t } from '@/i18n'
import { agentToolResult } from '@/api'
import AppButton from '@/components/AppButton.vue'
import AppIcon from '@/components/AppIcon.vue'
import CopyButton from '@/components/CopyButton.vue'

const PAGE_CHARS = 8000

const props = defineProps({
  visible: { type: Boolean, default: false },
  resultId: { type: String, default: '' }
})

const emit = defineEmits(['close'])

const content = ref('')
const totalChars = ref(0)
const nextOffset = ref(0)
const hasMore = ref(false)
const loading = ref(false)
const error = ref('')

function close() {
  emit('close')
}

async function load(offset, append) {
  if (!props.resultId || loading.value) return
  loading.value = true
  error.value = ''
  const result = await agentToolResult(props.resultId, { offset, limit: PAGE_CHARS })
  loading.value = false
  if (!result || result.success !== true) {
    error.value = String(result?.error || t('读取完整结果失败'))
    return
  }
  content.value = append ? content.value + String(result.content || '') : String(result.content || '')
  totalChars.value = Number(result.total_chars) || content.value.length
  hasMore.value = Boolean(result.has_more)
  nextOffset.value = Number(result.next_offset) || content.value.length
}

function loadMore() {
  if (loading.value || !hasMore.value) return
  void load(nextOffset.value, true)
}

watch(
  () => [props.visible, props.resultId],
  ([visible, resultId]) => {
    if (!visible || !resultId) return
    content.value = ''
    totalChars.value = 0
    nextOffset.value = 0
    hasMore.value = false
    error.value = ''
    void load(0, false)
  },
  { immediate: true }
)
</script>

<style scoped>
.tool-result-overlay {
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

.tool-result-dialog {
  display: flex;
  flex-direction: column;
  width: 760px;
  max-width: 100%;
  max-height: calc(100vh - 48px);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-lg);
  background: var(--surface);
  box-shadow: var(--shadow-lg);
  overflow: hidden;
}

.tool-result-header {
  flex-shrink: 0;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 16px 18px 12px;
  border-bottom: 1px solid var(--border-color);
}

.tool-result-header h2 {
  margin: 0;
  color: var(--text-primary);
  font-size: var(--font-size-md);
  font-weight: 600;
}

.tool-result-sub {
  display: block;
  margin-top: 2px;
  color: var(--text-tertiary);
  font-size: var(--font-size-xs);
}

.tool-result-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.tool-result-body {
  flex: 1;
  min-height: 0;
  padding: 14px 18px;
  overflow: auto;
}

.tool-result-hint {
  font-size: var(--font-size-sm);
  color: var(--text-tertiary);
}

.tool-result-hint.is-error {
  color: var(--error-dark);
}

.tool-result-text {
  margin: 0;
  font-family: var(--font-mono);
  font-size: var(--font-size-xs);
  line-height: 1.6;
  color: var(--text-primary);
  white-space: pre-wrap;
  word-break: break-word;
}

.tool-result-footer {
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
