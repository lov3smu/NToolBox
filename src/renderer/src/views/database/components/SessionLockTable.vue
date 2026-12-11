<template>
  <div class="lock-section">
    <div class="lock-section-title">{{ t(title) }}</div>
    <div class="session-table-scroll">
      <table class="result-table session-table">
        <thead>
          <tr>
            <th v-for="column in columns" :key="column">{{ t(column) }}</th>
          </tr>
        </thead>
        <tbody>
          <slot />
          <tr v-if="empty">
            <td :colspan="columns.length" class="session-empty">{{ t(emptyText) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<script setup lang="ts">
import { t } from '@/i18n'

defineProps({
  title: { type: String, required: true },
  columns: { type: Array as any, required: true },
  empty: { type: Boolean, default: false },
  emptyText: { type: String, default: '' }
})
</script>
