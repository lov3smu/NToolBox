<template>
  <div class="plan-node">
    <div class="plan-node-row">
      <span class="plan-node-op">{{ t(node.title) }}</span>
      <span v-if="node.tag" class="plan-node-tag">{{ node.tag }}</span>
      <span v-for="metric in node.metrics" :key="metric.label" class="plan-node-metric">
        <span class="plan-node-metric-label">{{ t(metric.label) }}</span>
        {{ metric.value }}
      </span>
    </div>
    <div v-if="node.children.length" class="plan-node-children">
      <ExplainPlanNode v-for="(child, index) in node.children" :key="index" :node="child" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { t } from '@/i18n'

defineProps({
  node: { type: Object as any, required: true }
})
</script>
