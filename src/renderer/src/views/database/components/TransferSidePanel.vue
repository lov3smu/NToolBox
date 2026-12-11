<template>
  <section class="transfer-side">
    <div
      :class="['transfer-side-title', side === 'source' ? 'transfer-side-title-source' : 'transfer-side-title-target']"
    >
      {{ title }}
    </div>
    <label class="transfer-field">
      <span>{{ connectionLabel }}</span>
      <AppSelect
        :model-value="connection"
        block
        :disabled="disabled"
        :options="connectionOptions"
        @update:model-value="$emit('update:connection', $event)"
        @change="$emit('connectionChange', $event)"
      />
    </label>
    <label class="transfer-field">
      <span>{{ databaseLabel }}</span>
      <AppSelect
        :model-value="database"
        block
        :disabled="disabled || !connection || loadingDatabases"
        :options="databaseOptions"
        @update:model-value="$emit('update:database', $event)"
        @change="$emit('databaseChange', $event)"
      />
    </label>
  </section>
</template>

<script setup lang="ts">
import { AppSelect } from '@/components'

defineProps({
  side: { type: String, required: true },
  title: { type: String, required: true },
  connectionLabel: { type: String, required: true },
  databaseLabel: { type: String, required: true },
  connection: { type: String, default: '' },
  database: { type: String, default: '' },
  connectionOptions: { type: Array as any, default: () => [] },
  databaseOptions: { type: Array as any, default: () => [] },
  disabled: { type: Boolean, default: false },
  loadingDatabases: { type: Boolean, default: false }
})

defineEmits(['update:connection', 'update:database', 'connectionChange', 'databaseChange'])
</script>
