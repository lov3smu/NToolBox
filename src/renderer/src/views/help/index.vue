<template>
  <PageLayout :title="t('插件开发说明')" :subtitle="t('插件清单、权限与声明式贡献点参考')">
    <div class="page-body help-page">
      <section class="panel">
        <div class="panel-body">
          <article class="help-markdown" v-html="renderedGuide" />
        </div>
      </section>
    </div>
  </PageLayout>
</template>

<script setup lang="ts">
defineOptions({ name: 'PluginDevelopmentHelp' })

import { PageLayout } from '@/components'
import { t } from '@/i18n'
import { renderMarkdown } from '@/utils/markdown'
import pluginDevelopmentGuide from '@resources/help/plugin-development.md?raw'

const renderedGuide = renderMarkdown(pluginDevelopmentGuide)
</script>

<style scoped lang="scss">
.help-page {
  max-width: 980px;
}

.help-markdown {
  color: var(--text-primary);
  font-size: var(--font-size-base, 14px);
  line-height: 1.7;
  overflow-wrap: anywhere;
}

.help-markdown :deep(h2) {
  margin: 22px 0 8px;
  padding-bottom: 6px;
  border-bottom: 1px solid var(--border-color);
  font-size: var(--font-size-md);
}

.help-markdown :deep(h2:first-child) {
  margin-top: 0;
}

.help-markdown :deep(h3) {
  margin: 18px 0 6px;
  font-size: var(--font-size-base, 14px);
}

.help-markdown :deep(h4) {
  margin: 14px 0 6px;
  font-size: var(--font-size-dense);
}

.help-markdown :deep(ul),
.help-markdown :deep(ol) {
  margin: 8px 0;
  padding-left: 22px;
}

.help-markdown :deep(li) {
  margin: 4px 0;
}

.help-markdown :deep(.code-block) {
  margin: 10px 0;
  padding: 10px 12px;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
  background: var(--surface-muted);
  overflow: auto;
  font-size: var(--font-size-dense);
  line-height: 1.55;
}

.help-markdown :deep(.inline-code) {
  padding: 1px 4px;
  border-radius: 4px;
  background: var(--surface-muted);
  font-family: var(--font-mono);
}

.help-markdown :deep(blockquote) {
  margin: 10px 0;
  padding: 8px 12px;
  border-left: 3px solid var(--accent-color);
  background: var(--surface-muted);
  color: var(--text-secondary);
}

.help-markdown :deep(a) {
  color: var(--accent-color);
}
</style>
