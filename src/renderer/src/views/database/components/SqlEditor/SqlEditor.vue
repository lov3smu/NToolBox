<template>
  <div ref="editorContainer" class="sql-editor-container" />
</template>

<script setup lang="ts">
import type { SqlEditorProps, SqlEditorEmits } from './types'
import { useSqlEditor } from './useSqlEditor'

const props = withDefaults(defineProps<SqlEditorProps>(), {
  modelValue: '',
  tables: () => [],
  databases: () => [],
  schema: null,
  snippets: () => [],
  placeholder: '',
  connectionName: '',
  database: '',
  settings: null
})

const emit = defineEmits<SqlEditorEmits>()

const { editorContainer, editorApi } = useSqlEditor(props, emit)

defineExpose(editorApi)
</script>

<style scoped lang="scss" src="./styles/sql-editor.scss"></style>
