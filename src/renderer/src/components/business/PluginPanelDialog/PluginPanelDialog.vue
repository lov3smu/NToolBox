<template>
  <ModalLayer :visible="visible" @close="close">
    <div class="plugin-panel-overlay" @click.self="close">
      <section role="dialog" aria-modal="true" aria-labelledby="plugin-panel-title" class="plugin-panel-dialog">
        <header class="plugin-panel-head">
          <div class="plugin-panel-heading">
            <h2 id="plugin-panel-title">{{ panel?.title || t('只读面板') }}</h2>
            <p v-if="pluginName">{{ pluginName }}</p>
          </div>
          <AppButton size="xs" variant="ghost" icon :aria-label="t('关闭')" @click="close">
            <AppIcon name="close" :size="14" />
          </AppButton>
        </header>
        <div class="plugin-panel-body">
          <p v-if="panel?.description" class="plugin-panel-desc">{{ panel.description }}</p>
          <div v-if="panel?.content" class="plugin-panel-content" v-html="renderedContent" />
          <p v-else class="plugin-panel-empty">{{ t('暂无内容') }}</p>
        </div>
      </section>
    </div>
  </ModalLayer>
</template>

<script setup lang="ts">
import type { PluginPanelDialogProps, PluginPanelDialogEmits } from './types'
import { computed } from 'vue'
import AppButton from '@/components/base/AppButton/AppButton.vue'
import AppIcon from '@/components/base/AppIcon/AppIcon.vue'
import ModalLayer from '@/components/base/ModalLayer/ModalLayer.vue'
import { t } from '@/i18n'
import { renderMarkdown } from '@/utils/markdown'

const props = withDefaults(defineProps<PluginPanelDialogProps>(), {
  visible: false,
  panel: null,
  pluginName: ''
})
const emit = defineEmits<PluginPanelDialogEmits>()

const renderedContent = computed(() => renderMarkdown(props.panel?.content || ''))

function close() {
  emit('close')
}
</script>

<style scoped lang="scss">
.plugin-panel-overlay {
  position: fixed;
  inset: 0;
  z-index: 9999;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: var(--overlay-bg);
  backdrop-filter: blur(4px);
}

.plugin-panel-dialog {
  display: flex;
  flex-direction: column;
  width: min(680px, 92vw);
  max-height: min(720px, 86vh);
  overflow: hidden;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  background: var(--surface);
  box-shadow: var(--shadow-lg);
}

.plugin-panel-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 16px;
  border-bottom: 1px solid var(--border-color);
}

.plugin-panel-heading {
  min-width: 0;
}

.plugin-panel-heading h2 {
  margin: 0 0 4px;
  font-size: var(--font-size-md);
}

.plugin-panel-heading p {
  margin: 0;
  color: var(--text-tertiary);
  font-size: var(--font-size-dense);
}

.plugin-panel-body {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px 16px;
  overflow: auto;
}

.plugin-panel-desc,
.plugin-panel-empty {
  margin: 0;
  color: var(--text-tertiary);
  font-size: var(--font-size-dense);
}

.plugin-panel-content {
  color: var(--text-primary);
  font-size: var(--font-size-base, 14px);
  line-height: 1.65;
}

.plugin-panel-content :deep(h1),
.plugin-panel-content :deep(h2),
.plugin-panel-content :deep(h3),
.plugin-panel-content :deep(h4) {
  margin: 12px 0 6px;
  font-size: var(--font-size-md);
}

.plugin-panel-content :deep(h1:first-child),
.plugin-panel-content :deep(h2:first-child) {
  margin-top: 0;
}

.plugin-panel-content :deep(p) {
  margin: 8px 0;
}

.plugin-panel-content :deep(ul),
.plugin-panel-content :deep(ol) {
  margin: 8px 0;
  padding-left: 20px;
}

.plugin-panel-content :deep(.code-block) {
  margin: 10px 0;
  padding: 10px 12px;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
  background: var(--surface-muted);
  overflow: auto;
}

.plugin-panel-content :deep(.inline-code) {
  padding: 1px 4px;
  border-radius: 4px;
  background: var(--surface-muted);
  font-family: var(--font-mono);
}

.plugin-panel-content :deep(a) {
  color: var(--accent-color);
}
</style>
