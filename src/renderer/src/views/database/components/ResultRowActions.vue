<template>
  <td class="row-action-col">
    <button v-if="deleted" class="row-action-btn" :title="t('撤销删除')" @click="$emit('restore')">
      <AppIcon name="refresh" />
    </button>
    <template v-else>
      <button v-if="duplicable" class="row-action-btn" :title="t('复制为新行')" @click="$emit('duplicate')">
        <AppIcon name="copy" />
      </button>
      <button v-if="insertable" class="row-action-btn" :title="t('复制为 INSERT 语句')" @click="$emit('insert')">
        <AppIcon name="code" />
      </button>
      <button class="row-action-btn danger" :title="t('删除行')" @click="$emit('delete')">
        <AppIcon name="trash" />
      </button>
    </template>
  </td>
</template>

<script setup lang="ts">
import { t } from '@/i18n'
import { AppIcon } from '@/components'

defineProps({
  deleted: { type: Boolean, default: false },
  duplicable: { type: Boolean, default: false },
  insertable: { type: Boolean, default: false }
})

defineEmits(['restore', 'duplicate', 'insert', 'delete'])
</script>
