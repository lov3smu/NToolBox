<template>
  <tr class="insert-row">
    <td class="row-index-col" :class="{ 'is-frozen': frozenCount > 0 }" :style="indexStyle">
      <span class="insert-badge">+</span>
    </td>
    <td
      v-for="fieldName in fields"
      :key="fieldName"
      :class="{ 'is-frozen': isFrozen(fieldName) }"
      :style="columnStyle(fieldName)"
      @contextmenu.prevent.stop="$emit('cellMenu', $event, fieldName)"
    >
      <TypedCellInput
        :kind="cellEditorKind(cellMeta(fieldName)?.columnType || cellMeta(fieldName)?.dataType)"
        :engine="engine"
        :value="formatCellInput(values[fieldName])"
        :placeholder="cellMeta(fieldName)?.autoIncrement ? t('自动') : ''"
        :disabled="disabled"
        @commit="$emit('commit', fieldName, $event)"
        @invalid="$emit('invalid')"
      />
    </td>
    <td v-if="showActions" class="row-action-col">
      <button class="row-action-btn danger" :title="removeTitle || t('移除新增行')" @click="$emit('remove')">
        <AppIcon name="close" />
      </button>
    </td>
  </tr>
</template>

<script setup lang="ts">
import { t } from '@/i18n'
import { AppIcon } from '@/components'
import TypedCellInput from './TypedCellInput.vue'
import { formatCellInput } from '../cellFormat'
import { cellEditorKind } from '../cellEditing'

defineProps({
  fields: { type: Array as any, required: true },
  values: { type: Object as any, required: true },
  engine: { type: String, default: '' },
  cellMeta: { type: Function as any, required: true },
  isFrozen: { type: Function as any, required: true },
  columnStyle: { type: Function as any, required: true },
  frozenCount: { type: Number, default: 0 },
  indexStyle: { type: Object as any, default: undefined },
  disabled: { type: Boolean, default: false },
  showActions: { type: Boolean, default: true },
  removeTitle: { type: String, default: '' }
})

defineEmits(['commit', 'invalid', 'remove', 'cellMenu'])
</script>
