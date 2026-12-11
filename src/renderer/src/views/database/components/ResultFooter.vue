<template>
  <div class="result-footer">
    <div class="footer-left">
      <slot />
      <ResultPagination
        v-if="paginated"
        :jump-page="jumpPage"
        :page="page"
        :total-pages="totalPages"
        @update:jump-page="$emit('update:jumpPage', $event)"
        @first="$emit('first')"
        @prev="$emit('prev')"
        @next="$emit('next')"
        @last="$emit('last')"
        @jump="$emit('jump')"
      />
    </div>
    <div class="footer-right">
      <slot name="right" />
      <label v-if="showPageSize" class="page-size-group">
        <span class="page-size-label">{{ t('每页') }}</span>
        <AppSelect
          class="page-size-select"
          size="xs"
          :model-value="pageSize || 100"
          :options="pageSizeOptions"
          @change="$emit('pageSizeChange', $event)"
        />
      </label>
    </div>
  </div>
</template>

<script setup lang="ts">
import { t } from '@/i18n'
import { AppSelect } from '@/components'
import ResultPagination from './ResultPagination.vue'

defineProps({
  paginated: { type: Boolean, default: false },
  jumpPage: { type: [Number, String], default: '' },
  page: { type: Number, default: 0 },
  totalPages: { type: Number, default: 0 },
  showPageSize: { type: Boolean, default: false },
  pageSize: { type: Number, default: 100 },
  pageSizeOptions: { type: Array as any, default: () => [] }
})

defineEmits(['update:jumpPage', 'first', 'prev', 'next', 'last', 'jump', 'pageSizeChange'])
</script>
