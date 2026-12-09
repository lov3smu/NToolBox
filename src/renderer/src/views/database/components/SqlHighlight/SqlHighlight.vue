<template>
  <pre class="sql-highlight"><code v-if="code" v-html="html"></code><template v-else>{{ placeholder }}</template></pre>
</template>

<script setup lang="ts">
import type { SqlHighlightProps } from './types'
import { computed } from 'vue'
import { highlightSqlToHtml } from '@/utils/sqlHighlight'

const props = withDefaults(defineProps<SqlHighlightProps>(), {
  code: '',
  placeholder: ''
})

const html = computed(() => highlightSqlToHtml(props.code))
</script>
